package dev.aperto

/**
 * Pure Kotlin IPv4/UDP/DNS wire-format parser and sinkhole response builder.
 * Zero Android SDK dependencies so it can be unit-tested directly on the JVM.
 */
class ParsedDnsQuery(
    val srcIp: ByteArray,
    val dstIp: ByteArray,
    val srcPort: Int,
    val dstPort: Int,
    val dnsOffset: Int,
    val dnsLength: Int,
    val transactionId: Int,
    val requestFlags: Int,
    val qname: String,
    val qtype: Int,
    val qclass: Int,
    val questionEndOffset: Int
)

object DnsPacketFilter {
    const val VPN_CLIENT_IP = "10.89.0.1"
    const val VPN_DNS_SERVER = "10.89.0.2"
    val FALLBACK_UPSTREAM_DNS = listOf("1.1.1.1", "8.8.8.8")

    const val IPV4_PROTOCOL_UDP = 17
    const val DNS_PORT = 53
    const val QTYPE_A = 1
    const val QTYPE_AAAA = 28
    const val QCLASS_IN = 1
    const val SINKHOLE_TTL_SECONDS = 60

    fun parseIpv4UdpDnsQuery(packet: ByteArray, length: Int = packet.size): ParsedDnsQuery? {
        if (length < 20 || packet.size < length) return null

        val version = (packet[0].toInt() ushr 4) and 0x0F
        if (version != 4) return null

        val ihl = (packet[0].toInt() and 0x0F) * 4
        if (ihl < 20 || ihl + 8 > length) return null

        val totalLength = readU16(packet, 2)
        if (totalLength < ihl + 8 || totalLength > length) return null

        // Reject non-initial IPv4 fragments.
        val flagsAndFrag = readU16(packet, 6)
        if ((flagsAndFrag and 0x1FFF) != 0) return null

        val protocol = packet[9].toInt() and 0xFF
        if (protocol != IPV4_PROTOCOL_UDP) return null

        val srcPort = readU16(packet, ihl)
        val dstPort = readU16(packet, ihl + 2)
        if (dstPort != DNS_PORT) return null

        val udpLength = readU16(packet, ihl + 4)
        if (udpLength < 8 || ihl + udpLength > totalLength) return null

        val dnsOffset = ihl + 8
        val dnsLength = udpLength - 8
        if (dnsLength < 12) return null

        val transactionId = readU16(packet, dnsOffset)
        val flags = readU16(packet, dnsOffset + 2)
        val isResponse = (flags and 0x8000) != 0
        if (isResponse) return null

        val qdCount = readU16(packet, dnsOffset + 4)
        if (qdCount < 1) return null

        val dnsLimit = dnsOffset + dnsLength
        var pos = dnsOffset + 12
        var jumped = false
        var questionEnd = -1
        var hops = 0
        val labels = mutableListOf<String>()

        while (pos < dnsLimit && hops < 16) {
            val len = packet[pos].toInt() and 0xFF
            if (len == 0) {
                if (!jumped) {
                    questionEnd = pos + 1
                }
                break
            }
            if ((len and 0xC0) == 0xC0) {
                if (pos + 1 >= dnsLimit) return null
                val ptr = ((len and 0x3F) shl 8) or (packet[pos + 1].toInt() and 0xFF)
                if (ptr < 12 || dnsOffset + ptr >= dnsLimit) return null
                if (!jumped) {
                    questionEnd = pos + 2
                    jumped = true
                }
                pos = dnsOffset + ptr
                hops++
                continue
            }
            if ((len and 0xC0) != 0) return null
            if (pos + 1 + len > dnsLimit) return null

            val sb = StringBuilder(len)
            for (i in 0 until len) {
                val b = packet[pos + 1 + i].toInt() and 0xFF
                if (b !in 0x21..0x7E) return null
                val ch = b.toChar()
                sb.append(if (ch in 'A'..'Z') ch.lowercaseChar() else ch)
            }
            labels.add(sb.toString())
            pos += 1 + len
        }

        if (questionEnd == -1 || labels.isEmpty() || questionEnd + 4 > dnsLimit) {
            return null
        }

        val qtype = readU16(packet, questionEnd)
        val qclass = readU16(packet, questionEnd + 2)

        return ParsedDnsQuery(
            srcIp = packet.copyOfRange(12, 16),
            dstIp = packet.copyOfRange(16, 20),
            srcPort = srcPort,
            dstPort = dstPort,
            dnsOffset = dnsOffset,
            dnsLength = dnsLength,
            transactionId = transactionId,
            requestFlags = flags,
            qname = labels.joinToString("."),
            qtype = qtype,
            qclass = qclass,
            questionEndOffset = questionEnd
        )
    }

    fun extractDnsPayload(query: ParsedDnsQuery, originalPacket: ByteArray): ByteArray {
        return originalPacket.copyOfRange(query.dnsOffset, query.dnsOffset + query.dnsLength)
    }

    fun buildBlockedDnsResponse(
        query: ParsedDnsQuery,
        originalPacket: ByteArray,
        useZeroIp: Boolean = true
    ): ByteArray {
        val questionStart = query.dnsOffset + 12
        val questionBytesLen = (query.questionEndOffset + 4) - questionStart

        val emitZeroA = useZeroIp && query.qclass == QCLASS_IN && query.qtype == QTYPE_A
        val emitZeroAAAA = useZeroIp && query.qclass == QCLASS_IN && query.qtype == QTYPE_AAAA
        val answerBytesLen = when {
            emitZeroA -> 12 + 4
            emitZeroAAAA -> 12 + 16
            else -> 0
        }
        val rcode = if (useZeroIp) 0 else 3 // NOERROR (0) vs NXDOMAIN (3)
        val anCount = if (answerBytesLen > 0) 1 else 0

        val dnsResp = ByteArray(12 + questionBytesLen + answerBytesLen)
        writeU16(dnsResp, 0, query.transactionId)
        val respFlags = 0x8080 or (query.requestFlags and 0x0100) or rcode
        writeU16(dnsResp, 2, respFlags)
        writeU16(dnsResp, 4, 1) // QDCOUNT = 1
        writeU16(dnsResp, 6, anCount)
        writeU16(dnsResp, 8, 0) // NSCOUNT = 0
        writeU16(dnsResp, 10, 0) // ARCOUNT = 0

        System.arraycopy(originalPacket, questionStart, dnsResp, 12, questionBytesLen)

        if (answerBytesLen > 0) {
            val ans = 12 + questionBytesLen
            dnsResp[ans] = 0xC0.toByte()
            dnsResp[ans + 1] = 0x0C.toByte() // compression pointer to QNAME at offset 12
            writeU16(dnsResp, ans + 2, query.qtype)
            writeU16(dnsResp, ans + 4, query.qclass)
            writeU32(dnsResp, ans + 6, SINKHOLE_TTL_SECONDS)
            val rdLen = if (emitZeroA) 4 else 16
            writeU16(dnsResp, ans + 10, rdLen)
            // RDATA stays all zero bytes (0.0.0.0 or ::).
        }

        return wrapDnsResponseInIpv4Udp(query, dnsResp, dnsResp.size)
    }

    fun wrapDnsResponseInIpv4Udp(
        query: ParsedDnsQuery,
        dnsPayload: ByteArray,
        dnsPayloadLength: Int = dnsPayload.size
    ): ByteArray {
        val udpLength = 8 + dnsPayloadLength
        val totalLength = 20 + udpLength
        val packet = ByteArray(totalLength)

        // IPv4 header (swap source and destination IPs)
        packet[0] = 0x45.toByte() // version=4, IHL=5 (20 bytes)
        packet[1] = 0x00
        writeU16(packet, 2, totalLength)
        writeU16(packet, 4, query.transactionId)
        writeU16(packet, 6, 0x4000) // Don't Fragment
        packet[8] = 64.toByte() // TTL
        packet[9] = IPV4_PROTOCOL_UDP.toByte()
        writeU16(packet, 10, 0) // checksum placeholder
        System.arraycopy(query.dstIp, 0, packet, 12, 4)
        System.arraycopy(query.srcIp, 0, packet, 16, 4)
        val ipChecksum = computeIpv4Checksum(packet, 0, 20)
        writeU16(packet, 10, ipChecksum)

        // UDP header (swap source and destination ports)
        writeU16(packet, 20, query.dstPort)
        writeU16(packet, 22, query.srcPort)
        writeU16(packet, 24, udpLength)
        writeU16(packet, 26, 0) // checksum placeholder
        System.arraycopy(dnsPayload, 0, packet, 28, dnsPayloadLength)
        val udpChecksum = computeUdpChecksum(packet, 12, 16, 20, udpLength)
        writeU16(packet, 26, udpChecksum)

        return packet
    }

    fun computeIpv4Checksum(packet: ByteArray, offset: Int, headerLength: Int): Int {
        var sum = 0
        var i = offset
        val end = offset + headerLength
        while (i < end) {
            if (i == offset + 10) {
                i += 2
                continue
            }
            val hi = packet[i].toInt() and 0xFF
            val lo = if (i + 1 < end) packet[i + 1].toInt() and 0xFF else 0
            sum += (hi shl 8) or lo
            i += 2
        }
        while ((sum ushr 16) != 0) {
            sum = (sum and 0xFFFF) + (sum ushr 16)
        }
        return sum.inv() and 0xFFFF
    }

    fun computeUdpChecksum(
        packet: ByteArray,
        srcIpOffset: Int,
        dstIpOffset: Int,
        udpOffset: Int,
        udpLength: Int
    ): Int {
        var sum = 0
        // IPv4 pseudo-header
        sum += readU16(packet, srcIpOffset)
        sum += readU16(packet, srcIpOffset + 2)
        sum += readU16(packet, dstIpOffset)
        sum += readU16(packet, dstIpOffset + 2)
        sum += IPV4_PROTOCOL_UDP
        sum += udpLength

        var i = udpOffset
        val end = udpOffset + udpLength
        while (i < end) {
            if (i == udpOffset + 6) {
                i += 2
                continue
            }
            val hi = packet[i].toInt() and 0xFF
            val lo = if (i + 1 < end) packet[i + 1].toInt() and 0xFF else 0
            sum += (hi shl 8) or lo
            i += 2
        }
        while ((sum ushr 16) != 0) {
            sum = (sum and 0xFFFF) + (sum ushr 16)
        }
        val inverted = sum.inv() and 0xFFFF
        return if (inverted == 0) 0xFFFF else inverted
    }

    fun readU16(buf: ByteArray, offset: Int): Int {
        return ((buf[offset].toInt() and 0xFF) shl 8) or (buf[offset + 1].toInt() and 0xFF)
    }

    fun writeU16(buf: ByteArray, offset: Int, value: Int) {
        buf[offset] = ((value ushr 8) and 0xFF).toByte()
        buf[offset + 1] = (value and 0xFF).toByte()
    }

    fun writeU32(buf: ByteArray, offset: Int, value: Int) {
        buf[offset] = ((value ushr 24) and 0xFF).toByte()
        buf[offset + 1] = ((value ushr 16) and 0xFF).toByte()
        buf[offset + 2] = ((value ushr 8) and 0xFF).toByte()
        buf[offset + 3] = (value and 0xFF).toByte()
    }
}

data class DnsUpstreamResolution(
    val servers: List<String>,
    val usingFallbackOnly: Boolean
)

/**
 * Pure Kotlin diagnostics helpers for Android's local VPN DNS shield.
 */
object DnsDiagnostics {
    fun buildUpstreamList(
        linkDnsIps: List<String>,
        fallbacks: List<String> = DnsPacketFilter.FALLBACK_UPSTREAM_DNS
    ): DnsUpstreamResolution {
        val networkServers = LinkedHashSet<String>()
        linkDnsIps.forEach { raw ->
            val ip = raw.trim()
            if (ip.isNotEmpty() &&
                ip != DnsPacketFilter.VPN_DNS_SERVER &&
                ip != DnsPacketFilter.VPN_CLIENT_IP &&
                ip != "127.0.0.1"
            ) {
                networkServers.add(ip)
            }
        }
        val usingFallbackOnly = networkServers.isEmpty()
        val combined = LinkedHashSet<String>(networkServers)
        fallbacks.forEach { raw ->
            val ip = raw.trim()
            if (ip.isNotEmpty() && ip != DnsPacketFilter.VPN_DNS_SERVER) {
                combined.add(ip)
            }
        }
        return DnsUpstreamResolution(
            servers = combined.toList(),
            usingFallbackOnly = usingFallbackOnly
        )
    }

    fun formatPrivateDnsWarning(
        isPrivateDnsActive: Boolean,
        privateDnsServerName: String?
    ): String? {
        if (!isPrivateDnsActive) return null
        val host = privateDnsServerName?.trim().orEmpty()
        val detail = if (host.isNotEmpty()) " ($host)" else ""
        return "System Private DNS (DoT)$detail is active and can bypass UDP port 53 filtering. " +
            "Set Private DNS to Off in Network Settings for full domain shielding."
    }

    fun formatUpstreamSummary(
        servers: List<String>,
        usingFallbackOnly: Boolean
    ): String {
        if (servers.isEmpty()) return "None"
        val suffix = if (usingFallbackOnly) " (fallback)" else ""
        return servers.joinToString(", ") + suffix
    }
}
