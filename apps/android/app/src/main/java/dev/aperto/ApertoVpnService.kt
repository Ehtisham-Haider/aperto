package dev.aperto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor

/**
 * Local-only on-device VPN service for domain-level filtering on Android.
 * Never routes user browsing traffic to any external server.
 */
class ApertoVpnService : VpnService() {
    private var vpnInterface: ParcelFileDescriptor? = null
    private var policyConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    companion object {
        const val ACTION_START = "dev.aperto.VPN_START"
        const val ACTION_STOP = "dev.aperto.VPN_STOP"
        const val ACTION_RELOAD = "dev.aperto.VPN_RELOAD"
        private const val CHANNEL_ID = "aperto_vpn_shield"
        private const val NOTIFICATION_ID = 1001

        @Volatile
        var isRunning: Boolean = false
            private set
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        policyConfig = PolicyStore(this).load().toPolicyConfig()

        when (action) {
            ACTION_STOP -> {
                stopShield()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_RELOAD -> {
                return START_STICKY
            }
            else -> {
                startForeground(NOTIFICATION_ID, buildNotification())
                if (vpnInterface == null) {
                    val builder = Builder()
                        .setSession("Aperto Local Focus Filter")
                        .addAddress("10.89.0.1", 32)
                        .addDnsServer("10.89.0.2")
                    vpnInterface = builder.establish()
                    isRunning = vpnInterface != null
                }
                return START_STICKY
            }
        }
    }

    private fun buildNotification(): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.vpn_channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
            manager.createNotificationChannel(channel)
            return Notification.Builder(this, CHANNEL_ID)
                .setContentTitle(getString(R.string.vpn_notification_title))
                .setContentText(getString(R.string.vpn_notification_text))
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setOngoing(true)
                .build()
        }
        @Suppress("DEPRECATION")
        return Notification.Builder(this)
            .setContentTitle(getString(R.string.vpn_notification_title))
            .setContentText(getString(R.string.vpn_notification_text))
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .build()
    }

    private fun stopShield() {
        vpnInterface?.close()
        vpnInterface = null
        isRunning = false
    }

    fun shouldBlockDomain(hostname: String): Boolean {
        return FocusPolicyEngine.evaluateDomain(hostname, policyConfig) == FilterDecision.BLOCK
    }

    override fun onDestroy() {
        stopShield()
        super.onDestroy()
    }
}
