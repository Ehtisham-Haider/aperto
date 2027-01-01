package dev.aperto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DnsPacketFilterTest {
    private fun buildIpv4UdpDnsQueryPacket(
        domain: String,
        qtype: Int = DnsPacketFilter.QTYPE_A,
        qclass: Int = DnsPacketFilter.QCLASS_IN,
        txId: Int = 0x1234,
        flags: Int = 0x0100, // RD = 1
        srcIp: ByteArray = byteArrayOf(10, 89, 0, 1),
        dstIp: ByteArray = byteArrayOf(10, 89, 0, 2),
        srcPort: Int = 54321,
        dstPort: Int = 53
    ): ByteArray {
        val labelBytes = mutableListOf<Byte>()
        for (label in domain.split(".")) {
            labelBytes.add(label.length.toByte())
            label.toByteArray(Charsets.US_ASCII).forEach { labelBytes.add(it) }
        }
        labelBytes.add(0)

        val dnsLen = 12 + labelBytes.size + 4
        val udpLen = 8 + dnsLen
        val totalLen = 20 + udpLen
        val pkt = ByteArray(totalLen)

        // IPv4 header
        pkt[0] = 0x45.toByte()
        DnsPacketFilter.writeU16(pkt, 2, totalLen)
        DnsPacketFilter.writeU16(pkt, 6, 0x4000)
        pkt[8] = 64.toByte()
        pkt[9] = 17.toByte()
        System.arraycopy(srcIp, 0, pkt, 12, 4)
        System.arraycopy(dstIp, 0, pkt, 16, 4)
        DnsPacketFilter.writeU16(pkt, 10, DnsPacketFilter.computeIpv4Checksum(pkt, 0, 20))

        // UDP header
        DnsPacketFilter.writeU16(pkt, 20, srcPort)
        DnsPacketFilter.writeU16(pkt, 22, dstPort)
        DnsPacketFilter.writeU16(pkt, 24, udpLen)

        // DNS header
        DnsPacketFilter.writeU16(pkt, 28, txId)
        DnsPacketFilter.writeU16(pkt, 30, flags)
        DnsPacketFilter.writeU16(pkt, 32, 1) // QDCOUNT = 1

        // QNAME + QTYPE + QCLASS
        var pos = 40
        labelBytes.forEach { pkt[pos++] = it }
        DnsPacketFilter.writeU16(pkt, pos, qtype)
        DnsPacketFilter.writeU16(pkt, pos + 2, qclass)

        // UDP checksum
        DnsPacketFilter.writeU16(pkt, 26, DnsPacketFilter.computeUdpChecksum(pkt, 12, 16, 20, udpLen))
        return pkt
    }

    @Test
    fun parsesValidIpv4UdpDnsQueryAndLowercasesDomain() {
        val pkt = buildIpv4UdpDnsQueryPacket("WWW.TikTok.COM", txId = 0xABCD)
        val parsed = DnsPacketFilter.parseIpv4UdpDnsQuery(pkt, pkt.size)
        assertNotNull(parsed)
        parsed!!
        assertEquals("www.tiktok.com", parsed.qname)
        assertEquals(0xABCD, parsed.transactionId)
        assertEquals(DnsPacketFilter.QTYPE_A, parsed.qtype)
        assertEquals(DnsPacketFilter.QCLASS_IN, parsed.qclass)
        assertEquals(54321, parsed.srcPort)
        assertEquals(53, parsed.dstPort)
        assertArrayEquals(byteArrayOf(10, 89, 0, 1), parsed.srcIp)
        assertArrayEquals(byteArrayOf(10, 89, 0, 2), parsed.dstIp)
    }

    @Test
    fun rejectsNonUdpNonDnsResponsesAndMalformedPackets() {
        assertNull(DnsPacketFilter.parseIpv4UdpDnsQuery(ByteArray(10)))

        // TCP packet (protocol = 6)
        val tcp = buildIpv4UdpDnsQueryPacket("tiktok.com")
        tcp[9] = 6.toByte()
        assertNull(DnsPacketFilter.parseIpv4UdpDnsQuery(tcp))

        // Non-DNS destination port
        val wrongPort = buildIpv4UdpDnsQueryPacket("tiktok.com", dstPort = 443)
        assertNull(DnsPacketFilter.parseIpv4UdpDnsQuery(wrongPort))

        // DNS response packet (QR = 1)
        val resp = buildIpv4UdpDnsQueryPacket("tiktok.com", flags = 0x8180)
        assertNull(DnsPacketFilter.parseIpv4UdpDnsQuery(resp))

        // Truncated packet
        val valid = buildIpv4UdpDnsQueryPacket("tiktok.com")
        assertNull(DnsPacketFilter.parseIpv4UdpDnsQuery(valid, valid.size - 5))
    }

    @Test
    fun buildsValidZeroIpSinkholeForARecordWithValidChecksums() {
        val pkt = buildIpv4UdpDnsQueryPacket("www.tiktok.com", qtype = DnsPacketFilter.QTYPE_A, txId = 0x4242)
        val query = DnsPacketFilter.parseIpv4UdpDnsQuery(pkt)!!
        val resp = DnsPacketFilter.buildBlockedDnsResponse(query, pkt, useZeroIp = true)

        // Swapped IPs & ports
        assertArrayEquals(byteArrayOf(10, 89, 0, 2), resp.copyOfRange(12, 16))
        assertArrayEquals(byteArrayOf(10, 89, 0, 1), resp.copyOfRange(16, 20))
        assertEquals(53, DnsPacketFilter.readU16(resp, 20))
        assertEquals(54321, DnsPacketFilter.readU16(resp, 22))

        // Verify IPv4 header checksum recomputes identically
        val ipChecksumInPacket = DnsPacketFilter.readU16(resp, 10)
        assertEquals(ipChecksumInPacket, DnsPacketFilter.computeIpv4Checksum(resp, 0, 20))

        // Verify UDP checksum recomputes identically
        val udpLen = DnsPacketFilter.readU16(resp, 24)
        val udpChecksumInPacket = DnsPacketFilter.readU16(resp, 26)
        assertEquals(udpChecksumInPacket, DnsPacketFilter.computeUdpChecksum(resp, 12, 16, 20, udpLen))

        // Verify DNS header: matching TXID, QR=1, RA=1, RD=1, NOERROR, ANCOUNT=1
        assertEquals(0x4242, DnsPacketFilter.readU16(resp, 28))
        assertEquals(0x8180, DnsPacketFilter.readU16(resp, 30))
        assertEquals(1, DnsPacketFilter.readU16(resp, 32))
        assertEquals(1, DnsPacketFilter.readU16(resp, 34))

        // Verify trailing RDLENGTH=4 and RDATA=0.0.0.0
        assertEquals(4, DnsPacketFilter.readU16(resp, resp.size - 6))
        assertArrayEquals(byteArrayOf(0, 0, 0, 0), resp.copyOfRange(resp.size - 4, resp.size))
    }

    @Test
    fun buildsValidZeroIpv6SinkholeForAaaaRecord() {
        val pkt = buildIpv4UdpDnsQueryPacket("m.twitch.tv", qtype = DnsPacketFilter.QTYPE_AAAA, txId = 0x5555)
        val query = DnsPacketFilter.parseIpv4UdpDnsQuery(pkt)!!
        val resp = DnsPacketFilter.buildBlockedDnsResponse(query, pkt, useZeroIp = true)

        assertEquals(1, DnsPacketFilter.readU16(resp, 34)) // ANCOUNT = 1
        assertEquals(16, DnsPacketFilter.readU16(resp, resp.size - 18)) // RDLENGTH = 16
        assertArrayEquals(ByteArray(16), resp.copyOfRange(resp.size - 16, resp.size))
    }

    @Test
    fun returnsNodataForHttpsQueryAndNxdomainWhenRequested() {
        val httpsPkt = buildIpv4UdpDnsQueryPacket("tiktok.com", qtype = 65, txId = 0x7777)
        val query = DnsPacketFilter.parseIpv4UdpDnsQuery(httpsPkt)!!

        val nodata = DnsPacketFilter.buildBlockedDnsResponse(query, httpsPkt, useZeroIp = true)
        assertEquals(0x8180, DnsPacketFilter.readU16(nodata, 30)) // NOERROR
        assertEquals(0, DnsPacketFilter.readU16(nodata, 34)) // ANCOUNT = 0

        val nx = DnsPacketFilter.buildBlockedDnsResponse(query, httpsPkt, useZeroIp = false)
        assertEquals(0x8183, DnsPacketFilter.readU16(nx, 30)) // NXDOMAIN
        assertEquals(0, DnsPacketFilter.readU16(nx, 34)) // ANCOUNT = 0
    }

    @Test
    fun integratesWithFocusPolicyEngineAndForwardsAllowedPayload() {
        val cfg = AndroidPolicyConfig(blockedDomains = setOf("tiktok.com", "twitch.tv"))
        val blockedQuery = DnsPacketFilter.parseIpv4UdpDnsQuery(buildIpv4UdpDnsQueryPacket("api.tiktok.com"))!!
        val allowedQuery = DnsPacketFilter.parseIpv4UdpDnsQuery(buildIpv4UdpDnsQueryPacket("github.com"))!!
        val allowedPkt = buildIpv4UdpDnsQueryPacket("github.com")

        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateDomain(blockedQuery.qname, cfg))
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluateDomain(allowedQuery.qname, cfg))

        val payload = DnsPacketFilter.extractDnsPayload(allowedQuery, allowedPkt)
        assertTrue(payload.size >= 12)
        assertEquals(allowedQuery.transactionId, DnsPacketFilter.readU16(payload, 0))

        val wrapped = DnsPacketFilter.wrapDnsResponseInIpv4Udp(allowedQuery, payload, payload.size)
        assertEquals(20 + 8 + payload.size, wrapped.size)
    }

    @Test
    fun buildsUpstreamDnsListFilteringLoopbackAndVirtualResolver() {
        val resolved = DnsDiagnostics.buildUpstreamList(
            linkDnsIps = listOf("10.89.0.2", "10.89.0.1", "127.0.0.1", " 192.168.1.1 ", "192.168.1.1", "9.9.9.9")
        )
        assertEquals(listOf("192.168.1.1", "9.9.9.9", "1.1.1.1", "8.8.8.8"), resolved.servers)
        assertEquals(false, resolved.usingFallbackOnly)
        assertEquals(
            "192.168.1.1, 9.9.9.9, 1.1.1.1, 8.8.8.8",
            DnsDiagnostics.formatUpstreamSummary(resolved.servers, resolved.usingFallbackOnly)
        )

        val fallbackOnly = DnsDiagnostics.buildUpstreamList(listOf("10.89.0.2", " "))
        assertEquals(listOf("1.1.1.1", "8.8.8.8"), fallbackOnly.servers)
        assertEquals(true, fallbackOnly.usingFallbackOnly)
        assertEquals(
            "1.1.1.1, 8.8.8.8 (fallback)",
            DnsDiagnostics.formatUpstreamSummary(fallbackOnly.servers, fallbackOnly.usingFallbackOnly)
        )
    }

    @Test
    fun formatsPrivateDnsWarningOnlyWhenActive() {
        assertNull(DnsDiagnostics.formatPrivateDnsWarning(false, "dns.google"))
        val withHost = DnsDiagnostics.formatPrivateDnsWarning(true, "dns.google")
        assertNotNull(withHost)
        assertTrue(withHost!!.contains("dns.google"))
        assertTrue(withHost.contains("Private DNS"))

        val withoutHost = DnsDiagnostics.formatPrivateDnsWarning(true, null)
        assertNotNull(withoutHost)
        assertTrue(withoutHost!!.contains("UDP port 53"))
    }
}
