package dev.aperto

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Build

/**
 * Restores Aperto's local enforcement services after device reboot (`ACTION_BOOT_COMPLETED`)
 * or app update (`ACTION_MY_PACKAGE_REPLACED`), honoring active Commitment Locks as a hard guard.
 *
 * Uses credential-encrypted `PolicyStore` (available after first unlock), so we intentionally
 * subscribe to `BOOT_COMPLETED` rather than `LOCKED_BOOT_COMPLETED`.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (!BootRecoveryPlanner.isSupportedAction(action)) return

        val store = PolicyStore(context)
        val state = store.load()
        val vpnPrepared = try {
            VpnService.prepare(context) == null
        } catch (_: Exception) {
            false
        }
        val hasUsageAccess = AppBlockMonitorService.hasUsageStatsPermission(context)

        val decision = BootRecoveryPlanner.decide(
            action = action,
            autoResumeOnBoot = state.autoResumeOnBoot,
            enforcementEnabled = state.enforcementEnabled,
            effectivelyLocked = state.isEffectivelyLocked(),
            vpnPrepared = vpnPrepared,
            hasUsageAccess = hasUsageAccess
        )

        val failures = mutableListOf<String>()

        if (decision.startVpn) {
            val vpnIntent = Intent(context, ApertoVpnService::class.java).setAction(ApertoVpnService.ACTION_START)
            try {
                startForegroundCompat(context, vpnIntent)
            } catch (e: Exception) {
                failures.add("VPN start failed: ${e.message ?: "blocked by OS"}")
            }
        }

        if (decision.startAppMonitor) {
            val monitorIntent = Intent(context, AppBlockMonitorService::class.java)
                .setAction(AppBlockMonitorService.ACTION_START)
            try {
                startForegroundCompat(context, monitorIntent)
            } catch (e: Exception) {
                failures.add("App Monitor start failed: ${e.message ?: "blocked by OS"}")
            }
        }

        val status = if (failures.isEmpty()) {
            decision.reason
        } else {
            "${decision.reason} (${failures.joinToString("; ")})"
        }
        store.recordBootRecoveryStatus(status)
    }

    private fun startForegroundCompat(context: Context, intent: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent)
        } else {
            context.startService(intent)
        }
    }
}
