package dev.aperto

import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * Local-only foreground service using UsageStatsManager to detect configured blocked apps
 * entering the foreground and present Aperto's pause screen.
 *
 * Honest OS requirement: Android requires the user to explicitly grant Usage Access
 * (PACKAGE_USAGE_STATS) and, for reliable overlay launch from background on Android 10+,
 * Display Over Other Apps (SYSTEM_ALERT_WINDOW). Without overlay permission, Aperto posts
 * a high-priority fallback notification instead.
 */
class AppBlockMonitorService : Service() {
    private var monitorThread: Thread? = null

    @Volatile
    private var loopActive: Boolean = false

    @Volatile
    private var cachedAppState: AndroidAppState = AndroidAppState()

    @Volatile
    private var policyConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    @Volatile
    private var commitmentLockState: CommitmentLockState = CommitmentLockState()

    private var lastConfigLoadMs: Long = 0L
    private var lastObservedPackage: String? = null
    private var lastBlockActionMs: Long = 0L

    companion object {
        const val ACTION_START = "dev.aperto.APP_MONITOR_START"
        const val ACTION_STOP = "dev.aperto.APP_MONITOR_STOP"
        const val ACTION_RELOAD = "dev.aperto.APP_MONITOR_RELOAD"

        private const val CHANNEL_ID = "aperto_app_monitor"
        private const val ALERT_CHANNEL_ID = "aperto_app_block_alerts"
        private const val NOTIFICATION_ID = 1002
        private const val ALERT_NOTIFICATION_ID = 1003
        private const val POLL_INTERVAL_MS = 1000L
        private const val CONFIG_REFRESH_MS = 2000L
        private const val EVENT_LOOKBACK_MS = 10_000L

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var isScheduleEnforcing: Boolean = true
            private set

        @Volatile
        var lastEnforcementReason: String = ""
            private set

        @Volatile
        var lastBlockedPackage: String = ""
            private set

        private val blockedLaunchCounter = AtomicLong(0)
        private val snoozedPackages = ConcurrentHashMap<String, Long>()

        val blockedAppLaunches: Long
            get() = blockedLaunchCounter.get()

        fun snoozePackage(packageName: String, durationMs: Long = AndroidEnforcementPolicy.DEFAULT_SNOOZE_DURATION_MS) {
            if (packageName.isNotBlank()) {
                snoozedPackages[packageName.trim()] = System.currentTimeMillis() + durationMs
            }
        }

        fun clearSnoozes() {
            snoozedPackages.clear()
        }

        fun hasUsageStatsPermission(context: Context): Boolean {
            val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                appOps.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName
                )
            } else {
                @Suppress("DEPRECATION")
                appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName
                )
            }
            return mode == AppOpsManager.MODE_ALLOWED
        }

        fun hasOverlayPermission(context: Context): Boolean {
            return Settings.canDrawOverlays(context)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        reloadStateFromStore()

        when (action) {
            ACTION_STOP -> {
                stopMonitor()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_RELOAD -> {
                return START_STICKY
            }
            else -> {
                ensureNotificationChannels()
                startForeground(NOTIFICATION_ID, buildMonitorNotification())
                startMonitorLoop()
                return START_STICKY
            }
        }
    }

    private fun reloadStateFromStore() {
        refreshStateIfNeeded(System.currentTimeMillis(), force = true)
    }

    private fun refreshStateIfNeeded(nowMs: Long, force: Boolean): AndroidAppState {
        if (!force && (nowMs - lastConfigLoadMs) < CONFIG_REFRESH_MS) {
            return cachedAppState
        }
        lastConfigLoadMs = nowMs
        val state = PolicyStore(this).load()
        cachedAppState = state
        policyConfig = state.toPolicyConfig()
        commitmentLockState = state.toCommitmentLockState()
        if (CommitmentLockVerifier.isEffectivelyLocked(commitmentLockState)) {
            clearSnoozes()
        }
        return state
    }

    private fun startMonitorLoop() {
        if (loopActive && monitorThread?.isAlive == true) {
            isRunning = true
            return
        }
        loopActive = true
        isRunning = true
        lastObservedPackage = null

        monitorThread = Thread({
            while (loopActive) {
                try {
                    checkForegroundApp()
                } catch (_: Exception) {
                    // Never crash monitor thread on OEM UsageStats quirks.
                }
                try {
                    Thread.sleep(POLL_INTERVAL_MS)
                } catch (_: InterruptedException) {
                    break
                }
            }
        }, "ApertoAppMonitorLoop").apply {
            isDaemon = true
            start()
        }
    }

    private fun checkForegroundApp() {
        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (powerManager != null && !powerManager.isInteractive) {
            return
        }
        if (!hasUsageStatsPermission(this)) {
            return
        }

        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
        val now = System.currentTimeMillis()
        val events = usm.queryEvents(now - EVENT_LOOKBACK_MS, now) ?: return
        val event = UsageEvents.Event()
        var latestPkg: String? = null
        val resumeEventType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_RESUMED
        } else {
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_FOREGROUND
        }

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.eventType == resumeEventType && !event.packageName.isNullOrBlank()) {
                latestPkg = event.packageName
            }
        }

        val foreground = latestPkg ?: lastObservedPackage ?: return
        lastObservedPackage = foreground

        val state = refreshStateIfNeeded(now, force = false)
        val effectivelyLocked = CommitmentLockVerifier.isEffectivelyLocked(commitmentLockState)
        if (effectivelyLocked) {
            clearSnoozes()
        }
        val enforcement = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = state.enforcementEnabled,
            windows = state.scheduleWindows,
            fallbackMode = state.scheduleMode,
            allowance = state.toAllowanceState(),
            commitmentLocked = effectivelyLocked
        )
        isScheduleEnforcing = enforcement.shouldEnforce
        lastEnforcementReason = enforcement.reason
        if (!enforcement.shouldEnforce) return

        val snoozeUntil = if (effectivelyLocked) 0L else (snoozedPackages[foreground] ?: 0L)
        val shouldBlock = AndroidEnforcementPolicy.shouldTriggerAppBlock(
            foregroundPackage = foreground,
            selfPackage = packageName,
            config = policyConfig,
            snoozedUntilEpochMs = snoozeUntil,
            nowEpochMs = now
        )
        if (!shouldBlock) return
        if (!AndroidEnforcementPolicy.hasCooldownElapsed(lastBlockActionMs, now)) return

        lastBlockActionMs = now
        lastBlockedPackage = foreground
        blockedLaunchCounter.incrementAndGet()
        try {
            PolicyStore(this).recordBlockEvent(BlockCategory.APP, foreground)
        } catch (_: Exception) {
            // Best-effort local analytics persistence must never disrupt app blocking.
        }

        val label = AndroidEnforcementPolicy.displayLabelForPackage(foreground)
        val reasonText = if (label != foreground) {
            "Blocked app: $label (${enforcement.reason})"
        } else {
            "Blocked app (${enforcement.reason})"
        }
        val overlayIntent = BlockedOverlayActivity.createIntent(
            context = this,
            blockedPackage = foreground,
            reason = reasonText,
            commitmentLocked = effectivelyLocked,
            allowSnooze = !effectivelyLocked
        )

        if (hasOverlayPermission(this)) {
            try {
                startActivity(overlayIntent)
                return
            } catch (_: Exception) {
                // Fall back to notification if OEM blocked the background launch.
            }
        }
        postBlockedAlertNotification(foreground, overlayIntent)
    }

    private fun postBlockedAlertNotification(blockedPkg: String, overlayIntent: Intent) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val pending = PendingIntent.getActivity(
            this,
            ALERT_NOTIFICATION_ID,
            overlayIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val label = AndroidEnforcementPolicy.displayLabelForPackage(blockedPkg)
        val notif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, ALERT_CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
            .setContentTitle(getString(R.string.app_block_alert_title))
            .setContentText("Paused $label — tap to return to focus.")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        manager.notify(ALERT_NOTIFICATION_ID, notif)
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                getString(R.string.app_monitor_channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
        )
        manager.createNotificationChannel(
            NotificationChannel(
                ALERT_CHANNEL_ID,
                getString(R.string.app_block_alert_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            )
        )
    }

    private fun buildMonitorNotification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle(getString(R.string.app_monitor_notification_title))
            .setContentText(getString(R.string.app_monitor_notification_text))
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .build()
    }

    private fun stopMonitor() {
        loopActive = false
        isRunning = false
        monitorThread?.interrupt()
        monitorThread = null
    }

    override fun onDestroy() {
        stopMonitor()
        super.onDestroy()
    }
}
