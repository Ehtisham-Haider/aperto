package dev.aperto

import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor

/**
 * Local-only on-device VPN service scaffold for domain-level filtering on Android.
 * Never routes user browsing traffic to any external server.
 */
class ApertoVpnService : VpnService() {
    private var vpnInterface: ParcelFileDescriptor? = null
    private var policyConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (vpnInterface == null) {
            val builder = Builder()
                .setSession("Aperto Local Focus Filter")
                .addAddress("10.89.0.1", 32)
                .addDnsServer("10.89.0.2")
            vpnInterface = builder.establish()
        }
        return START_STICKY
    }

    fun shouldBlockDomain(hostname: String): Boolean {
        return FocusPolicyEngine.evaluateDomain(hostname, policyConfig) == FilterDecision.BLOCK
    }

    override fun onDestroy() {
        vpnInterface?.close()
        vpnInterface = null
        super.onDestroy()
    }
}
