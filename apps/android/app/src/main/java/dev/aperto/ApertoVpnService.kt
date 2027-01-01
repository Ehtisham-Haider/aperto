package dev.aperto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/**
 * Local-only on-device VPN service for domain-level DNS filtering on Android.
 * Routes only DNS traffic sent to the virtual resolver (10.89.0.2/32) through TUN:
 * - Blocked domains receive an immediate local sinkhole response (0.0.0.0 / :: / NODATA).
 * - Allowed domains are forwarded via a protected UDP socket to the active network DNS server.
 * Zero browsing history ever leaves the device to any Aperto server.
 *
 * Honest OS limitation: if the user enables system Private DNS (DNS-over-TLS) or browser
 * DNS-over-HTTPS, those encrypted queries bypass UDP port 53 inspection.
 */
class ApertoVpnService : VpnService() {
    private var vpnInterface: ParcelFileDescriptor? = null
    private var tunOutput: FileOutputStream? = null
    private val writeLock = Any()
    private var readerThread: Thread? = null
    private var forwardExecutor: ExecutorService? = null

    @Volatile
    private var loopActive: Boolean = false

    @Volatile
    private var policyConfig: AndroidPolicyConfig = AndroidPolicyConfig()

    @Volatile
    private var cachedAppState: AndroidAppState = AndroidAppState()

    @Volatile
    private var lastConfigLoadMs: Long = 0L

    companion object {
        const val ACTION_START = "dev.aperto.VPN_START"
        const val ACTION_STOP = "dev.aperto.VPN_STOP"
        const val ACTION_RELOAD = "dev.aperto.VPN_RELOAD"
        private const val CHANNEL_ID = "aperto_vpn_shield"
        private const val NOTIFICATION_ID = 1001
        private const val TUN_MTU = 1500
        private const val MAX_PACKET_BYTES = 32767
        private const val UPSTREAM_TIMEOUT_MS = 2500
        private const val CONFIG_REFRESH_MS = 2000L

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var isScheduleEnforcing: Boolean = true
            private set

        @Volatile
        var lastEnforcementReason: String = ""
            private set

        private val blockedCounter = AtomicLong(0)
        private val allowedCounter = AtomicLong(0)
        private val upstreamFailureCounter = AtomicLong(0)

        @Volatile
        var lastBlockedDomain: String = ""
            private set

        @Volatile
        var upstreamDnsServers: List<String> = DnsPacketFilter.FALLBACK_UPSTREAM_DNS
            private set

        @Volatile
        var usingFallbackDnsOnly: Boolean = true
            private set

        @Volatile
        var privateDnsActive: Boolean = false
            private set

        @Volatile
        var privateDnsServerName: String = ""
            private set

        val blockedDnsCount: Long
            get() = blockedCounter.get()

        val allowedDnsCount: Long
            get() = allowedCounter.get()

        val upstreamFailureCount: Long
            get() = upstreamFailureCounter.get()

        data class NetworkDnsStatus(
            val upstreamServers: List<String>,
            val usingFallbackOnly: Boolean,
            val privateDnsActive: Boolean,
            val privateDnsServerName: String
        )

        fun inspectNetworkDnsStatus(context: Context): NetworkDnsStatus {
            val linkIps = mutableListOf<String>()
            var dotActive = false
            var dotServer = ""
            try {
                val cm = context.getSystemService(ConnectivityManager::class.java)
                val network = cm?.activeNetwork
                val props = if (network != null) cm.getLinkProperties(network) else null
                props?.dnsServers?.forEach { addr ->
                    val ip = addr.hostAddress
                    if (addr is Inet4Address && !ip.isNullOrBlank()) {
                        linkIps.add(ip)
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && props != null) {
                    dotActive = props.isPrivateDnsActive
                    dotServer = props.privateDnsServerName.orEmpty()
                }
            } catch (_: Exception) {
                // Safe fallback when network link properties are unavailable.
            }
            val resolved = DnsDiagnostics.buildUpstreamList(linkIps)
            upstreamDnsServers = resolved.servers
            usingFallbackDnsOnly = resolved.usingFallbackOnly
            privateDnsActive = dotActive
            privateDnsServerName = dotServer
            return NetworkDnsStatus(
                upstreamServers = resolved.servers,
                usingFallbackOnly = resolved.usingFallbackOnly,
                privateDnsActive = dotActive,
                privateDnsServerName = dotServer
            )
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        refreshPolicyIfNeeded(System.currentTimeMillis(), force = true)

        when (action) {
            ACTION_STOP -> {
                stopShield()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_RELOAD -> {
                inspectNetworkDnsStatus(this)
                return START_STICKY
            }
            else -> {
                startForeground(NOTIFICATION_ID, buildNotification())
                if (vpnInterface == null) {
                    val established = startShield()
                    if (!established) {
                        stopSelf()
                        return START_NOT_STICKY
                    }
                }
                return START_STICKY
            }
        }
    }

    private fun startShield(): Boolean {
        val builder = Builder()
            .setSession("Aperto Local Focus Filter")
            .setMtu(TUN_MTU)
            .addAddress(DnsPacketFilter.VPN_CLIENT_IP, 32)
            .addDnsServer(DnsPacketFilter.VPN_DNS_SERVER)
            .addRoute(DnsPacketFilter.VPN_DNS_SERVER, 32)

        // Ensure Aperto's own upstream DNS forwarding cannot loop back into TUN.
        try {
            builder.addDisallowedApplication(packageName)
        } catch (_: Exception) {
            // Safe fallback; every upstream socket also calls protect(socket).
        }

        val tun = builder.establish() ?: run {
            isRunning = false
            return false
        }

        vpnInterface = tun
        val input = FileInputStream(tun.fileDescriptor)
        val output = FileOutputStream(tun.fileDescriptor)
        tunOutput = output
        blockedCounter.set(0)
        allowedCounter.set(0)
        upstreamFailureCounter.set(0)
        lastBlockedDomain = ""
        inspectNetworkDnsStatus(this)
        loopActive = true
        isRunning = true

        val executor = Executors.newFixedThreadPool(4)
        forwardExecutor = executor

        readerThread = Thread({ runDnsPacketLoop(input, executor) }, "ApertoDnsLoop").apply {
            isDaemon = true
            start()
        }
        return true
    }

    private fun refreshPolicyIfNeeded(nowMs: Long, force: Boolean): EffectiveEnforcementDecision {
        val state = if (force || (nowMs - lastConfigLoadMs) >= CONFIG_REFRESH_MS) {
            lastConfigLoadMs = nowMs
            val loaded = PolicyStore(this).load()
            cachedAppState = loaded
            policyConfig = loaded.toPolicyConfig()
            loaded
        } else {
            cachedAppState
        }
        val decision = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = state.enforcementEnabled,
            windows = state.scheduleWindows,
            fallbackMode = state.scheduleMode,
            allowance = state.toAllowanceState(),
            commitmentLocked = state.isEffectivelyLocked()
        )
        isScheduleEnforcing = decision.shouldEnforce
        lastEnforcementReason = decision.reason
        return decision
    }

    private fun runDnsPacketLoop(input: FileInputStream, executor: ExecutorService) {
        val buffer = ByteArray(MAX_PACKET_BYTES)
        while (loopActive) {
            val readLen = try {
                input.read(buffer)
            } catch (_: Exception) {
                break
            }
            if (readLen <= 0) {
                continue
            }

            val query = DnsPacketFilter.parseIpv4UdpDnsQuery(buffer, readLen) ?: continue
            val currentPacket = buffer.copyOf(readLen)
            val enforcement = refreshPolicyIfNeeded(System.currentTimeMillis(), force = false)
            val blocked = enforcement.shouldEnforce &&
                FocusPolicyEngine.evaluateDomain(query.qname, policyConfig) == FilterDecision.BLOCK

            if (blocked) {
                blockedCounter.incrementAndGet()
                lastBlockedDomain = query.qname
                try {
                    PolicyStore(this).recordBlockEvent(BlockCategory.DNS, query.qname)
                } catch (_: Exception) {
                    // Best-effort local analytics persistence must never disrupt DNS sinkholing.
                }
                val sinkhole = DnsPacketFilter.buildBlockedDnsResponse(query, currentPacket, useZeroIp = true)
                writeTunPacket(sinkhole)
            } else {
                allowedCounter.incrementAndGet()
                val payload = DnsPacketFilter.extractDnsPayload(query, currentPacket)
                if (loopActive) {
                    try {
                        executor.execute {
                            forwardDnsUpstream(query, payload)
                        }
                    } catch (_: java.util.concurrent.RejectedExecutionException) {
                        // Service shutting down.
                    }
                }
            }
        }
    }

    private fun forwardDnsUpstream(query: ParsedDnsQuery, dnsPayload: ByteArray) {
        val upstreams = resolveUpstreamDnsServers()
        val respBuf = ByteArray(4096)
        for (server in upstreams) {
            if (!loopActive) return
            var socket: DatagramSocket? = null
            try {
                socket = DatagramSocket()
                if (!protect(socket)) {
                    continue
                }
                socket.soTimeout = UPSTREAM_TIMEOUT_MS
                val address = InetAddress.getByName(server)
                val outPacket = DatagramPacket(dnsPayload, dnsPayload.size, address, DnsPacketFilter.DNS_PORT)
                socket.send(outPacket)

                val inPacket = DatagramPacket(respBuf, respBuf.size)
                socket.receive(inPacket)
                if (inPacket.length >= 12) {
                    val wrapped = DnsPacketFilter.wrapDnsResponseInIpv4Udp(query, respBuf, inPacket.length)
                    writeTunPacket(wrapped)
                    return
                }
            } catch (_: Exception) {
                // Try the next upstream resolver.
            } finally {
                try {
                    socket?.close()
                } catch (_: Exception) {
                    // ignore
                }
            }
        }
        upstreamFailureCounter.incrementAndGet()
    }

    private fun resolveUpstreamDnsServers(): List<String> {
        return inspectNetworkDnsStatus(this).upstreamServers
    }

    private fun writeTunPacket(packet: ByteArray) {
        synchronized(writeLock) {
            try {
                if (loopActive) {
                    tunOutput?.write(packet)
                }
            } catch (_: Exception) {
                // Tunnel likely closed during shutdown.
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
        loopActive = false
        isRunning = false
        forwardExecutor?.shutdownNow()
        forwardExecutor = null
        try {
            vpnInterface?.close()
        } catch (_: Exception) {
            // ignore
        }
        vpnInterface = null
        synchronized(writeLock) {
            tunOutput = null
        }
        readerThread?.interrupt()
        readerThread = null
    }

    fun shouldBlockDomain(hostname: String): Boolean {
        val enforcement = refreshPolicyIfNeeded(System.currentTimeMillis(), force = false)
        if (!enforcement.shouldEnforce) return false
        return FocusPolicyEngine.evaluateDomain(hostname, policyConfig) == FilterDecision.BLOCK
    }

    override fun onDestroy() {
        stopShield()
        super.onDestroy()
    }
}
