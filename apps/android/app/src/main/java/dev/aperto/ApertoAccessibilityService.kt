package dev.aperto

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.atomic.AtomicLong

/**
 * Optional, explicitly opt-in AccessibilityService strictly scoped via XML config to
 * YouTube (com.google.android.youtube) and Instagram (com.instagram.android).
 *
 * Privacy guarantee:
 * - Never reads passwords, messages, banking apps, or any app outside YouTube/Instagram.
 * - Never logs, stores, or transmits screen text off-device.
 * - Inspects only view resource IDs and accessibility descriptions in memory to exit
 *   active Shorts, Reels, or Explore surfaces while keeping regular videos and DMs open.
 */
class ApertoAccessibilityService : AccessibilityService() {
    @Volatile
    private var cachedAppState: AndroidAppState = AndroidAppState()

    @Volatile
    private var cachedConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    @Volatile
    private var cachedLockState: CommitmentLockState = CommitmentLockState()

    private var lastConfigLoadMs: Long = 0L
    private var lastActionEpochMs: Long = 0L

    companion object {
        private const val CONFIG_REFRESH_MS = 2000L
        private const val MAX_TRAVERSED_NODES = 160

        @Volatile
        var isConnected: Boolean = false
            private set

        @Volatile
        var isScheduleEnforcing: Boolean = true
            private set

        @Volatile
        var lastEnforcementReason: String = ""
            private set

        @Volatile
        var lastBlockedSurface: String = ""
            private set

        @Volatile
        var lastMatchedSignalKind: SurfaceMatchKind = SurfaceMatchKind.NONE
            private set

        @Volatile
        var lastInspectedPackage: String = ""
            private set

        @Volatile
        var lastEventEpochMs: Long = 0L
            private set

        private val blockedSurfaceCounter = AtomicLong(0)
        private val eventsInspectedCounter = AtomicLong(0)
        private val youtubeShortsCounter = AtomicLong(0)
        private val instagramReelsCounter = AtomicLong(0)
        private val instagramExploreCounter = AtomicLong(0)

        val blockedSurfacesCount: Long
            get() = blockedSurfaceCounter.get()

        val eventsInspectedCount: Long
            get() = eventsInspectedCounter.get()

        val youtubeShortsBlockedCount: Long
            get() = youtubeShortsCounter.get()

        val instagramReelsBlockedCount: Long
            get() = instagramReelsCounter.get()

        val instagramExploreBlockedCount: Long
            get() = instagramExploreCounter.get()

        fun isServiceEnabledInSettings(context: Context): Boolean {
            return try {
                val enabled = Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                )
                AccessibilityDiagnostics.isEnabledInSettingsList(
                    enabledServicesSetting = enabled,
                    packageName = context.packageName,
                    serviceClassName = ApertoAccessibilityService::class.java.name
                )
            } catch (_: Exception) {
                false
            }
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isConnected = true
        refreshPolicyIfNeeded(System.currentTimeMillis(), force = true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.trim()?.lowercase().orEmpty()
        if (pkg != AndroidEnforcementPolicy.YOUTUBE_PACKAGE && pkg != AndroidEnforcementPolicy.INSTAGRAM_PACKAGE) {
            return
        }

        val now = System.currentTimeMillis()
        eventsInspectedCounter.incrementAndGet()
        lastInspectedPackage = pkg
        lastEventEpochMs = now
        refreshPolicyIfNeeded(now, force = false)
        val effectivelyLocked = CommitmentLockVerifier.isEffectivelyLocked(cachedLockState)
        val enforcement = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = cachedAppState.enforcementEnabled,
            windows = cachedAppState.scheduleWindows,
            fallbackMode = cachedAppState.scheduleMode,
            allowance = cachedAppState.toAllowanceState(),
            commitmentLocked = effectivelyLocked
        )
        isScheduleEnforcing = enforcement.shouldEnforce
        lastEnforcementReason = enforcement.reason
        if (!enforcement.shouldEnforce) return
        if (!AndroidEnforcementPolicy.hasCooldownElapsed(lastActionEpochMs, now)) return

        val root = rootInActiveWindow ?: return
        val viewIds = mutableSetOf<String>()
        val descriptions = mutableSetOf<String>()
        try {
            val rootPkg = root.packageName?.toString()?.trim()?.lowercase().orEmpty()
            if (rootPkg != pkg) return
            collectSignals(root, viewIds, descriptions, maxNodes = MAX_TRAVERSED_NODES)
        } finally {
            recycleLegacy(root)
        }

        val eval = AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(
            AccessibilitySurfaceSignal(
                packageName = pkg,
                viewIds = viewIds,
                contentDescriptions = descriptions
            ),
            cachedConfig
        )
        val reason = eval.reason

        if (reason == SurfaceBlockReason.NONE) return

        lastActionEpochMs = now
        lastBlockedSurface = reason.label
        lastMatchedSignalKind = eval.matchKind
        blockedSurfaceCounter.incrementAndGet()
        when (reason) {
            SurfaceBlockReason.YOUTUBE_SHORTS -> youtubeShortsCounter.incrementAndGet()
            SurfaceBlockReason.INSTAGRAM_REELS -> instagramReelsCounter.incrementAndGet()
            SurfaceBlockReason.INSTAGRAM_EXPLORE -> instagramExploreCounter.incrementAndGet()
            SurfaceBlockReason.NONE -> Unit
        }
        try {
            PolicyStore(this).recordBlockEvent(BlockCategory.SURFACE, reason.label)
        } catch (_: Exception) {
            // Best-effort local analytics persistence must never disrupt surface blocking.
        }

        performGlobalAction(GLOBAL_ACTION_BACK)
        try {
            startActivity(
                BlockedOverlayActivity.createIntent(
                    context = this,
                    blockedPackage = "",
                    reason = "${reason.label} paused (${enforcement.reason})",
                    commitmentLocked = effectivelyLocked,
                    allowSnooze = false
                )
            )
        } catch (_: Exception) {
            // Back action already exited the distraction surface.
        }
    }

    private fun refreshPolicyIfNeeded(now: Long, force: Boolean) {
        if (!force && (now - lastConfigLoadMs) < CONFIG_REFRESH_MS) return
        lastConfigLoadMs = now
        val state = PolicyStore(this).load()
        cachedAppState = state
        cachedConfig = state.toPolicyConfig()
        cachedLockState = state.toCommitmentLockState()
    }

    private fun collectSignals(
        root: AccessibilityNodeInfo,
        viewIds: MutableSet<String>,
        descriptions: MutableSet<String>,
        maxNodes: Int
    ) {
        val stack = ArrayDeque<AccessibilityNodeInfo>()
        stack.addLast(root)
        var visited = 0

        while (stack.isNotEmpty() && visited < maxNodes) {
            val node = stack.removeLast()
            visited++
            node.viewIdResourceName?.takeIf { it.isNotBlank() }?.let { viewIds.add(it) }
            node.contentDescription?.toString()?.takeIf { it.isNotBlank() && it.length <= 120 }?.let {
                descriptions.add(it)
            }

            val childCount = node.childCount
            for (i in 0 until childCount) {
                val child = node.getChild(i) ?: continue
                if (visited + stack.size < maxNodes) {
                    stack.addLast(child)
                } else {
                    recycleLegacy(child)
                }
            }
            if (node !== root) {
                recycleLegacy(node)
            }
        }

        while (stack.isNotEmpty()) {
            val remaining = stack.removeLast()
            if (remaining !== root) {
                recycleLegacy(remaining)
            }
        }
    }

    private fun recycleLegacy(node: AccessibilityNodeInfo) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            @Suppress("DEPRECATION")
            node.recycle()
        }
    }

    override fun onInterrupt() {
        // No persistent resources to flush.
    }

    override fun onDestroy() {
        isConnected = false
        super.onDestroy()
    }
}
