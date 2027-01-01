package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class AnalyticsEngineTest {

    @Test
    fun recordBlockIncrementsCategoriesAndNormalizesTargets() {
        val day = LocalDate.of(2027, 1, 2)
        var snap = AnalyticsSnapshot()
        snap = AnalyticsEngine.recordBlock(snap, BlockCategory.DNS, "  TikTok.COM ", day)
        snap = AnalyticsEngine.recordBlock(snap, BlockCategory.DNS, "tiktok.com", day)
        snap = AnalyticsEngine.recordBlock(snap, BlockCategory.APP, "com.zhiliaoapp.musically", day)
        snap = AnalyticsEngine.recordBlock(snap, BlockCategory.SURFACE, "YouTube Shorts", day)

        val bucket = snap.daily["2027-01-02"]!!
        assertEquals(2L, bucket.dnsBlocked)
        assertEquals(1L, bucket.appBlocked)
        assertEquals(1L, bucket.surfaceBlocked)
        assertEquals(4L, bucket.totalBlocked)

        assertEquals(2L, snap.targetCounts["dns|tiktok.com"])
        assertEquals(1L, snap.targetCounts["app|com.zhiliaoapp.musically"])
        assertEquals(1L, snap.targetCounts["surface|youtube shorts"])
    }

    @Test
    fun recordBlockPrunesOldDaysAndCapsTargets() {
        val today = LocalDate.of(2027, 4, 10)
        val tooOld = today.minusDays(AnalyticsEngine.MAX_RETENTION_DAYS.toLong()).toString()
        val keptEdge = today.minusDays((AnalyticsEngine.MAX_RETENTION_DAYS - 1).toLong()).toString()

        var snap = AnalyticsSnapshot(
            daily = mapOf(
                tooOld to DailyAnalyticsBucket(tooOld, dnsBlocked = 5),
                keptEdge to DailyAnalyticsBucket(keptEdge, dnsBlocked = 2)
            ),
            targetCounts = (1..AnalyticsEngine.MAX_TARGETS).associate { idx ->
                "dns|site$idx.com" to (idx.toLong() + 1L)
            }
        )

        snap = AnalyticsEngine.recordBlock(snap, BlockCategory.DNS, "winner.com", today)
        assertFalse(snap.daily.containsKey(tooOld))
        assertTrue(snap.daily.containsKey(keptEdge))
        assertTrue(snap.daily.containsKey(today.toString()))
        assertEquals(AnalyticsEngine.MAX_TARGETS, snap.targetCounts.size)
        assertFalse(snap.targetCounts.containsKey("dns|winner.com"))

        val highSnap = AnalyticsSnapshot(
            targetCounts = (1..AnalyticsEngine.MAX_TARGETS).associate { idx ->
                "dns|site$idx.com" to 1L
            } + ("dns|top.com" to 50L)
        )
        val afterPrune = AnalyticsEngine.recordBlock(highSnap, BlockCategory.DNS, "another.com", today)
        assertEquals(AnalyticsEngine.MAX_TARGETS, afterPrune.targetCounts.size)
        assertEquals(50L, afterPrune.targetCounts["dns|top.com"])
    }

    @Test
    fun buildSummaryFillsZeroGapsAndComputesMetrics() {
        val today = LocalDate.of(2027, 1, 7)
        val snap = AnalyticsSnapshot(
            daily = mapOf(
                "2027-01-01" to DailyAnalyticsBucket("2027-01-01", dnsBlocked = 3, appBlocked = 1),
                "2027-01-05" to DailyAnalyticsBucket("2027-01-05", surfaceBlocked = 6),
                "2027-01-07" to DailyAnalyticsBucket("2027-01-07", dnsBlocked = 4)
            ),
            targetCounts = mapOf(
                "dns|tiktok.com" to 7L,
                "surface|youtube shorts" to 6L,
                "app|com.zhiliaoapp.musically" to 1L
            )
        )

        val summary = AnalyticsEngine.buildSummary(
            snapshot = snap,
            rangeDays = 7,
            today = today,
            labelResolver = { cat, raw -> if (cat == BlockCategory.DNS && raw == "tiktok.com") "TikTok" else raw }
        )

        assertEquals(7, summary.series.size)
        assertEquals("2027-01-01", summary.series.first().date)
        assertEquals("2027-01-07", summary.series.last().date)
        assertEquals(0L, summary.series[1].total)
        assertEquals(14L, summary.totalBlocked)
        assertEquals(7L, summary.dnsBlocked)
        assertEquals(1L, summary.appBlocked)
        assertEquals(6L, summary.surfaceBlocked)
        assertEquals(2.0, summary.dailyAverage, 0.001)
        assertEquals("2027-01-05", summary.peakDate)
        assertEquals(6L, summary.peakCount)
        assertEquals("TikTok", summary.breakdown.first().label)
        assertEquals(50, summary.breakdown.first().sharePercent)
    }

    @Test
    fun emptySnapshotSummaryIsHonest() {
        val summary = AnalyticsEngine.buildSummary(AnalyticsSnapshot(), rangeDays = 7, today = LocalDate.of(2027, 1, 7))
        assertEquals(0L, summary.totalBlocked)
        assertEquals(0.0, summary.dailyAverage, 0.001)
        assertNull(summary.peakDate)
        assertEquals(0L, summary.peakCount)
        assertTrue(summary.breakdown.isEmpty())
    }

    @Test
    fun sanitizeCsvAndBuildCsvGuardFormulas() {
        assertEquals("'=SUM(A1)", AnalyticsEngine.sanitizeCsvCell("=SUM(A1)"))
        assertEquals("'+123", AnalyticsEngine.sanitizeCsvCell("+123"))
        assertEquals("'-cmd", AnalyticsEngine.sanitizeCsvCell("-cmd"))
        assertEquals("'@risk", AnalyticsEngine.sanitizeCsvCell("@risk"))
        assertEquals("\"a,b\"", AnalyticsEngine.sanitizeCsvCell("a,b"))
        assertEquals("\"say \"\"hi\"\"\"", AnalyticsEngine.sanitizeCsvCell("say \"hi\""))

        val today = LocalDate.of(2027, 1, 3)
        val snap = AnalyticsSnapshot(
            daily = mapOf(
                "2027-01-02" to DailyAnalyticsBucket("2027-01-02", dnsBlocked = 2, appBlocked = 1, surfaceBlocked = 3)
            )
        )
        val csv = AnalyticsEngine.buildCsv(snap, rangeDays = 3, today = today)
        val lines = csv.lines()
        assertEquals("date,dns_blocked,app_blocked,surface_blocked,total_blocked", lines[0])
        assertEquals("2027-01-01,0,0,0,0", lines[1])
        assertEquals("2027-01-02,2,1,3,6", lines[2])
        assertEquals("2027-01-03,0,0,0,0", lines[3])
    }

    @Test
    fun serializationRoundTripsAndSkipsMalformedEntries() {
        val daily = mapOf(
            "2027-01-01" to DailyAnalyticsBucket("2027-01-01", dnsBlocked = 4, appBlocked = 2, surfaceBlocked = 1),
            "2027-01-02" to DailyAnalyticsBucket("2027-01-02", 0, 0, 0)
        )
        val encodedDaily = AnalyticsEngine.serializeDaily(daily) + setOf("bad-row", "not-a-date|1|2|3", "2027-01-03|-1|2|3")
        val decodedDaily = AnalyticsEngine.deserializeDaily(encodedDaily)
        assertEquals(1, decodedDaily.size)
        assertEquals(daily["2027-01-01"], decodedDaily["2027-01-01"])

        val targets = mapOf(
            "dns|tiktok.com" to 10L,
            "surface|pipe|test%value" to 3L,
            "app|zero" to 0L
        )
        val encodedTargets = AnalyticsEngine.serializeTargets(targets) + setOf("broken", "dns|neg|-5")
        val decodedTargets = AnalyticsEngine.deserializeTargets(encodedTargets)
        assertEquals(2, decodedTargets.size)
        assertEquals(10L, decodedTargets["dns|tiktok.com"])
        assertEquals(3L, decodedTargets["surface|pipe|test%value"])
    }
}
