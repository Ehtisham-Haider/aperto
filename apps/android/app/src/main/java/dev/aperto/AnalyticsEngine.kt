package dev.aperto

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

enum class BlockCategory(val key: String, val label: String) {
    DNS("dns", "Website (DNS)"),
    APP("app", "App"),
    SURFACE("surface", "In-App Surface");

    companion object {
        fun fromKey(raw: String): BlockCategory? =
            entries.firstOrNull { it.key.equals(raw.trim(), ignoreCase = true) }
    }
}

data class DailyAnalyticsBucket(
    val date: String,
    val dnsBlocked: Long = 0L,
    val appBlocked: Long = 0L,
    val surfaceBlocked: Long = 0L
) {
    val totalBlocked: Long
        get() = dnsBlocked + appBlocked + surfaceBlocked
}

data class AnalyticsSnapshot(
    val daily: Map<String, DailyAnalyticsBucket> = emptyMap(),
    val targetCounts: Map<String, Long> = emptyMap()
)

data class DailySeriesPoint(
    val date: String,
    val label: String,
    val dnsBlocked: Long,
    val appBlocked: Long,
    val surfaceBlocked: Long,
    val total: Long
)

data class BreakdownEntry(
    val key: String,
    val rawTarget: String,
    val label: String,
    val category: BlockCategory?,
    val count: Long,
    val sharePercent: Int
)

data class AnalyticsSummary(
    val rangeDays: Int,
    val totalBlocked: Long,
    val dnsBlocked: Long,
    val appBlocked: Long,
    val surfaceBlocked: Long,
    val dailyAverage: Double,
    val peakDate: String?,
    val peakCount: Long,
    val series: List<DailySeriesPoint>,
    val breakdown: List<BreakdownEntry>
)

/**
 * Pure Kotlin local-only focus analytics engine for Aperto Android.
 * Tracks daily aggregated block counts by category (DNS / App / In-App Surface)
 * and top blocked rule targets without storing screen text or browsing URLs.
 */
object AnalyticsEngine {
    const val MAX_RETENTION_DAYS: Int = 90
    const val MAX_TARGETS: Int = 100
    const val DEFAULT_RANGE_DAYS: Int = 7

    private val shortDateFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("MM/dd", Locale.US)

    fun normalizeTarget(raw: String): String =
        raw.trim().lowercase(Locale.ROOT).take(120)

    fun buildTargetKey(category: BlockCategory, rawTarget: String): String =
        "${category.key}|${normalizeTarget(rawTarget)}"

    fun parseTargetKey(key: String): Pair<BlockCategory?, String> {
        val sep = key.indexOf('|')
        if (sep <= 0) return Pair(null, key)
        val cat = BlockCategory.fromKey(key.substring(0, sep))
        val target = key.substring(sep + 1)
        return Pair(cat, target)
    }

    fun recordBlock(
        snapshot: AnalyticsSnapshot,
        category: BlockCategory,
        target: String,
        date: LocalDate = LocalDate.now()
    ): AnalyticsSnapshot {
        val dateKey = date.toString()
        val current = snapshot.daily[dateKey] ?: DailyAnalyticsBucket(date = dateKey)
        val updatedBucket = when (category) {
            BlockCategory.DNS -> current.copy(dnsBlocked = current.dnsBlocked + 1L)
            BlockCategory.APP -> current.copy(appBlocked = current.appBlocked + 1L)
            BlockCategory.SURFACE -> current.copy(surfaceBlocked = current.surfaceBlocked + 1L)
        }

        val cutoff = date.minusDays((MAX_RETENTION_DAYS - 1).toLong())
        val prunedDaily = LinkedHashMap<String, DailyAnalyticsBucket>()
        snapshot.daily.forEach { (k, v) ->
            val parsed = runCatching { LocalDate.parse(k) }.getOrNull()
            if (parsed != null && !parsed.isBefore(cutoff)) {
                prunedDaily[k] = v
            }
        }
        prunedDaily[dateKey] = updatedBucket

        val updatedTargets = LinkedHashMap(snapshot.targetCounts)
        val normalized = normalizeTarget(target)
        if (normalized.isNotBlank()) {
            val targetKey = "${category.key}|$normalized"
            updatedTargets[targetKey] = (updatedTargets[targetKey] ?: 0L) + 1L
        }

        val prunedTargets = if (updatedTargets.size > MAX_TARGETS) {
            updatedTargets.entries
                .sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
                .take(MAX_TARGETS)
                .associate { it.key to it.value }
        } else {
            updatedTargets
        }

        return AnalyticsSnapshot(
            daily = prunedDaily,
            targetCounts = prunedTargets
        )
    }

    fun buildSummary(
        snapshot: AnalyticsSnapshot,
        rangeDays: Int = DEFAULT_RANGE_DAYS,
        today: LocalDate = LocalDate.now(),
        labelResolver: (BlockCategory?, String) -> String = { _, raw -> raw }
    ): AnalyticsSummary {
        val safeDays = rangeDays.coerceIn(1, MAX_RETENTION_DAYS)
        val start = today.minusDays((safeDays - 1).toLong())
        val series = ArrayList<DailySeriesPoint>(safeDays)
        var total = 0L
        var dnsTotal = 0L
        var appTotal = 0L
        var surfaceTotal = 0L
        var peakDate: String? = null
        var peakCount = 0L

        for (i in 0 until safeDays) {
            val d = start.plusDays(i.toLong())
            val key = d.toString()
            val bucket = snapshot.daily[key] ?: DailyAnalyticsBucket(date = key)
            val bucketTotal = bucket.totalBlocked
            series.add(
                DailySeriesPoint(
                    date = key,
                    label = d.format(shortDateFormatter),
                    dnsBlocked = bucket.dnsBlocked,
                    appBlocked = bucket.appBlocked,
                    surfaceBlocked = bucket.surfaceBlocked,
                    total = bucketTotal
                )
            )
            total += bucketTotal
            dnsTotal += bucket.dnsBlocked
            appTotal += bucket.appBlocked
            surfaceTotal += bucket.surfaceBlocked
            if (bucketTotal > peakCount) {
                peakCount = bucketTotal
                peakDate = key
            }
        }

        val allTargetTotal = snapshot.targetCounts.values.sum()
        val breakdown = snapshot.targetCounts.entries
            .filter { it.value > 0L }
            .sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
            .map { (key, count) ->
                val (category, rawTarget) = parseTargetKey(key)
                val share = if (allTargetTotal > 0L) {
                    ((count * 100.0) / allTargetTotal).toInt().coerceIn(0, 100)
                } else {
                    0
                }
                BreakdownEntry(
                    key = key,
                    rawTarget = rawTarget,
                    label = labelResolver(category, rawTarget),
                    category = category,
                    count = count,
                    sharePercent = share
                )
            }

        return AnalyticsSummary(
            rangeDays = safeDays,
            totalBlocked = total,
            dnsBlocked = dnsTotal,
            appBlocked = appTotal,
            surfaceBlocked = surfaceTotal,
            dailyAverage = total.toDouble() / safeDays.toDouble(),
            peakDate = peakDate,
            peakCount = peakCount,
            series = series,
            breakdown = breakdown
        )
    }

    /**
     * Formula-injection-safe CSV cell escaper (matches desktop `@aperto/desktop`).
     */
    fun sanitizeCsvCell(value: String): String {
        val guarded = if (
            value.isNotEmpty() &&
            (value[0] == '=' || value[0] == '+' || value[0] == '-' || value[0] == '@' || value[0] == '\t' || value[0] == '\r')
        ) {
            "'$value"
        } else {
            value
        }
        return if (guarded.contains(',') || guarded.contains('"') || guarded.contains('\n') || guarded.contains('\r')) {
            "\"${guarded.replace("\"", "\"\"")}\""
        } else {
            guarded
        }
    }

    fun buildCsv(
        snapshot: AnalyticsSnapshot,
        rangeDays: Int = 30,
        today: LocalDate = LocalDate.now()
    ): String {
        val summary = buildSummary(snapshot, rangeDays = rangeDays, today = today)
        val lines = ArrayList<String>(summary.series.size + 1)
        lines.add("date,dns_blocked,app_blocked,surface_blocked,total_blocked")
        for (point in summary.series) {
            lines.add(
                listOf(
                    sanitizeCsvCell(point.date),
                    point.dnsBlocked.toString(),
                    point.appBlocked.toString(),
                    point.surfaceBlocked.toString(),
                    point.total.toString()
                ).joinToString(",")
            )
        }
        return lines.joinToString("\n")
    }

    fun serializeDaily(daily: Map<String, DailyAnalyticsBucket>): Set<String> =
        daily.values
            .filter { it.totalBlocked > 0L }
            .sortedBy { it.date }
            .map { "${it.date}|${it.dnsBlocked}|${it.appBlocked}|${it.surfaceBlocked}" }
            .toSet()

    fun deserializeDaily(encoded: Set<String>): Map<String, DailyAnalyticsBucket> {
        val result = LinkedHashMap<String, DailyAnalyticsBucket>()
        for (entry in encoded) {
            val parts = entry.split('|')
            if (parts.size != 4) continue
            val date = parts[0].trim()
            if (runCatching { LocalDate.parse(date) }.isFailure) continue
            val dns = parts[1].toLongOrNull() ?: continue
            val app = parts[2].toLongOrNull() ?: continue
            val surface = parts[3].toLongOrNull() ?: continue
            if (dns < 0L || app < 0L || surface < 0L) continue
            result[date] = DailyAnalyticsBucket(
                date = date,
                dnsBlocked = dns,
                appBlocked = app,
                surfaceBlocked = surface
            )
        }
        return result
    }

    fun serializeTargets(targets: Map<String, Long>): Set<String> =
        targets.entries
            .filter { it.key.isNotBlank() && it.value > 0L }
            .map { "${escape(it.key)}|${it.value}" }
            .toSet()

    fun deserializeTargets(encoded: Set<String>): Map<String, Long> {
        val result = LinkedHashMap<String, Long>()
        for (entry in encoded) {
            val sep = entry.lastIndexOf('|')
            if (sep <= 0 || sep >= entry.length - 1) continue
            val count = entry.substring(sep + 1).toLongOrNull()?.coerceAtLeast(0L) ?: continue
            if (count <= 0L) continue
            val key = unescape(entry.substring(0, sep))
            if (key.isBlank()) continue
            result[key] = count
        }
        return result
    }

    private fun escape(raw: String): String =
        raw.replace("%", "%25").replace("|", "%7C")

    private fun unescape(raw: String): String =
        raw.replace("%7C", "|").replace("%25", "%")
}
