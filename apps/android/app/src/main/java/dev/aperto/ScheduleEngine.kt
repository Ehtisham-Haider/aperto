package dev.aperto

import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

data class AndroidScheduleWindow(
    val id: String,
    val name: String,
    val mode: String = "study",
    val daysOfWeek: Set<Int> = setOf(1, 2, 3, 4, 5), // ISO: 1 = Mon .. 7 = Sun
    val startHour: Int = 9,
    val startMinute: Int = 0,
    val endHour: Int = 17,
    val endMinute: Int = 0,
    val allDay: Boolean = false,
    val enabled: Boolean = true
)

data class AndroidAllowanceState(
    val dailyLimitMinutes: Int = 120,
    val usedMinutes: Int = 0,
    val resetHour: Int = 4,
    val resetMinute: Int = 0,
    val lastResetDate: String = ""
)

data class ScheduleEvaluation(
    val activeMode: String,
    val activeWindow: AndroidScheduleWindow?,
    val allowance: AndroidAllowanceState,
    val remainingMinutes: Int,
    val allowanceExhausted: Boolean,
    val didReset: Boolean
)

/**
 * Unified schedule-aware enforcement decision shared by Aperto's Android
 * VPN DNS sinkhole, UsageStatsManager app monitor, optional AccessibilityService,
 * and Dashboard UI.
 */
data class EffectiveEnforcementDecision(
    val shouldEnforce: Boolean,
    val activeMode: String,
    val activeWindowName: String,
    val remainingMinutes: Int,
    val allowanceExhausted: Boolean,
    val commitmentLocked: Boolean,
    val reason: String
)

/**
 * Pure Kotlin schedule & daily recreation allowance engine mirroring
 * `@aperto/core` and `crates/aperto-core`.
 *
 * Uses `java.time.LocalDateTime` (available on Android minSdk 26+) with zero
 * Android framework dependencies so it runs cleanly under standalone kotlinc/JUnit.
 */
object ScheduleEngine {
    val VALID_MODES: Set<String> = setOf("study", "work", "recreation")
    private val DATE_FORMATTER: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE

    fun normalizeMode(mode: String): String {
        val clean = mode.trim().lowercase(Locale.ROOT)
        return if (clean in VALID_MODES) clean else "study"
    }

    fun formatTime(hour: Int, minute: Int): String {
        val h = hour.coerceIn(0, 23)
        val m = minute.coerceIn(0, 59)
        return String.format(Locale.ROOT, "%02d:%02d", h, m)
    }

    /**
     * Logical budget day key (`YYYY-MM-DD`). Times strictly before the daily
     * reset boundary (`resetHour:resetMinute`) belong to the previous day.
     */
    fun formatBudgetDayKey(
        now: LocalDateTime,
        resetHour: Int,
        resetMinute: Int
    ): String {
        val nowMinutes = now.hour * 60 + now.minute
        val resetMinutes = resetHour.coerceIn(0, 23) * 60 + resetMinute.coerceIn(0, 59)
        val logicalDate = if (nowMinutes < resetMinutes) {
            now.toLocalDate().minusDays(1)
        } else {
            now.toLocalDate()
        }
        return logicalDate.format(DATE_FORMATTER)
    }

    /**
     * Resets `usedMinutes` to `0` when the logical budget day advances past
     * `allowance.lastResetDate`.
     */
    fun rolloverAllowanceIfNeeded(
        allowance: AndroidAllowanceState,
        now: LocalDateTime = LocalDateTime.now()
    ): Pair<AndroidAllowanceState, Boolean> {
        val budgetDay = formatBudgetDayKey(now, allowance.resetHour, allowance.resetMinute)
        val normalizedLimit = allowance.dailyLimitMinutes.coerceIn(0, 1440)
        val normalizedUsed = allowance.usedMinutes.coerceAtLeast(0)
        return if (allowance.lastResetDate != budgetDay) {
            val resetState = allowance.copy(
                dailyLimitMinutes = normalizedLimit,
                usedMinutes = 0,
                resetHour = allowance.resetHour.coerceIn(0, 23),
                resetMinute = allowance.resetMinute.coerceIn(0, 59),
                lastResetDate = budgetDay
            )
            val didReset = allowance.lastResetDate.isNotEmpty() || normalizedUsed > 0
            resetState to didReset
        } else {
            allowance.copy(
                dailyLimitMinutes = normalizedLimit,
                usedMinutes = normalizedUsed,
                resetHour = allowance.resetHour.coerceIn(0, 23),
                resetMinute = allowance.resetMinute.coerceIn(0, 59)
            ) to false
        }
    }

    /**
     * Evaluates whether a schedule window is active at `now`.
     * Handles both same-day windows and overnight wrap-around windows (e.g. 22:00 -> 06:00).
     */
    fun isWindowActive(window: AndroidScheduleWindow, now: LocalDateTime): Boolean {
        if (!window.enabled) return false
        val validDays = window.daysOfWeek.filter { it in 1..7 }.toSet()
        if (validDays.isEmpty()) return false

        val todayIso = now.dayOfWeek.value // 1 = Mon .. 7 = Sun
        val yesterdayIso = now.minusDays(1).dayOfWeek.value

        if (window.allDay) {
            return todayIso in validDays
        }

        val nowMinutes = now.hour * 60 + now.minute
        val startMinutes = window.startHour.coerceIn(0, 23) * 60 + window.startMinute.coerceIn(0, 59)
        val endMinutes = window.endHour.coerceIn(0, 23) * 60 + window.endMinute.coerceIn(0, 59)

        if (startMinutes == endMinutes) {
            return todayIso in validDays
        }

        return if (startMinutes < endMinutes) {
            todayIso in validDays && nowMinutes in startMinutes until endMinutes
        } else {
            // Overnight window: active late on start day OR early on the following day.
            (todayIso in validDays && nowMinutes >= startMinutes) ||
                (yesterdayIso in validDays && nowMinutes < endMinutes)
        }
    }

    /**
     * Evaluates active schedule windows and daily allowance rollover for `now`.
     * When multiple windows overlap, non-recreation focus windows (`study`/`work`)
     * take precedence over `recreation` windows.
     */
    fun evaluateSchedule(
        windows: List<AndroidScheduleWindow>,
        fallbackMode: String,
        allowance: AndroidAllowanceState,
        now: LocalDateTime = LocalDateTime.now()
    ): ScheduleEvaluation {
        val (rolled, didReset) = rolloverAllowanceIfNeeded(allowance, now)
        val matching = windows.filter { isWindowActive(it, now) }
        val activeWindow = matching.firstOrNull { normalizeMode(it.mode) != "recreation" }
            ?: matching.firstOrNull()
        val activeMode = if (activeWindow != null) {
            normalizeMode(activeWindow.mode)
        } else {
            normalizeMode(fallbackMode)
        }
        val remaining = (rolled.dailyLimitMinutes - rolled.usedMinutes).coerceAtLeast(0)
        return ScheduleEvaluation(
            activeMode = activeMode,
            activeWindow = activeWindow,
            allowance = rolled,
            remainingMinutes = remaining,
            allowanceExhausted = remaining == 0,
            didReset = didReset
        )
    }

    /**
     * Resolves whether Aperto should actively block distractions right now,
     * combining `enforcementEnabled`, active schedule window, daily recreation
     * allowance rollover, and active Commitment Lock state.
     *
     * Rules:
     * - If `configEnabled` is false and no Commitment Lock is active, enforcement is paused.
     * - If Commitment Lock is active, enforcement remains engaged even if `configEnabled` is false.
     * - In `study` or `work` mode, enforcement is active.
     * - In `recreation` mode, enforcement relaxes while daily allowance minutes remain,
     *   and automatically re-engages as soon as the allowance is exhausted.
     */
    fun resolveEffectiveEnforcement(
        configEnabled: Boolean,
        windows: List<AndroidScheduleWindow>,
        fallbackMode: String,
        allowance: AndroidAllowanceState,
        commitmentLocked: Boolean = false,
        now: LocalDateTime = LocalDateTime.now()
    ): EffectiveEnforcementDecision {
        val eval = evaluateSchedule(
            windows = windows,
            fallbackMode = fallbackMode,
            allowance = allowance,
            now = now
        )
        val windowName = eval.activeWindow?.name.orEmpty()
        val modeLabel = eval.activeMode.replaceFirstChar { it.titlecase(Locale.ROOT) }

        if (!configEnabled && !commitmentLocked) {
            return EffectiveEnforcementDecision(
                shouldEnforce = false,
                activeMode = eval.activeMode,
                activeWindowName = windowName,
                remainingMinutes = eval.remainingMinutes,
                allowanceExhausted = eval.allowanceExhausted,
                commitmentLocked = false,
                reason = "Filtering paused"
            )
        }

        if (!configEnabled && commitmentLocked) {
            return EffectiveEnforcementDecision(
                shouldEnforce = true,
                activeMode = eval.activeMode,
                activeWindowName = windowName,
                remainingMinutes = eval.remainingMinutes,
                allowanceExhausted = eval.allowanceExhausted,
                commitmentLocked = true,
                reason = "Commitment Lock active"
            )
        }

        if (eval.activeMode != "recreation") {
            val reason = if (windowName.isNotEmpty()) {
                "$modeLabel window: $windowName"
            } else {
                "$modeLabel mode active"
            }
            return EffectiveEnforcementDecision(
                shouldEnforce = true,
                activeMode = eval.activeMode,
                activeWindowName = windowName,
                remainingMinutes = eval.remainingMinutes,
                allowanceExhausted = eval.allowanceExhausted,
                commitmentLocked = commitmentLocked,
                reason = reason
            )
        }

        return if (eval.allowanceExhausted) {
            EffectiveEnforcementDecision(
                shouldEnforce = true,
                activeMode = eval.activeMode,
                activeWindowName = windowName,
                remainingMinutes = 0,
                allowanceExhausted = true,
                commitmentLocked = commitmentLocked,
                reason = "Daily recreation allowance exhausted"
            )
        } else {
            val breakLabel = if (windowName.isNotEmpty()) {
                "$windowName (${eval.remainingMinutes}m left)"
            } else {
                "Recreation break (${eval.remainingMinutes}m left)"
            }
            EffectiveEnforcementDecision(
                shouldEnforce = false,
                activeMode = eval.activeMode,
                activeWindowName = windowName,
                remainingMinutes = eval.remainingMinutes,
                allowanceExhausted = false,
                commitmentLocked = commitmentLocked,
                reason = breakLabel
            )
        }
    }

    fun formatEnforcementSummary(decision: EffectiveEnforcementDecision): String {
        val state = if (decision.shouldEnforce) "Enforcing" else "Relaxed"
        return "$state — ${decision.reason}"
    }

    /**
     * Consumes `minutes` from the daily recreation allowance after evaluating any
     * daily rollover boundary. Rejects non-positive or >1440 minute increments.
     */
    fun consumeAllowance(
        allowance: AndroidAllowanceState,
        minutes: Int,
        windows: List<AndroidScheduleWindow> = emptyList(),
        fallbackMode: String = "study",
        now: LocalDateTime = LocalDateTime.now()
    ): Result<ScheduleEvaluation> {
        if (minutes !in 1..1440) {
            return Result.failure(IllegalArgumentException("Minutes to consume must be between 1 and 1440."))
        }
        val (rolled, didReset) = rolloverAllowanceIfNeeded(allowance, now)
        val updated = rolled.copy(usedMinutes = (rolled.usedMinutes + minutes).coerceAtMost(1440))
        val eval = evaluateSchedule(windows, fallbackMode, updated, now)
        return Result.success(eval.copy(didReset = didReset))
    }

    /**
     * Checks whether a schedule or allowance change would weaken protections
     * while a Commitment Lock is effectively active.
     */
    fun isWeakeningScheduleChange(
        previousWindows: List<AndroidScheduleWindow>,
        nextWindows: List<AndroidScheduleWindow>,
        previousAllowance: AndroidAllowanceState,
        nextAllowance: AndroidAllowanceState
    ): Boolean {
        if (nextAllowance.dailyLimitMinutes > previousAllowance.dailyLimitMinutes) return true
        if (nextAllowance.usedMinutes < previousAllowance.usedMinutes) return true

        val nextById = nextWindows.associateBy { it.id }
        for (prev in previousWindows) {
            val prevIsFocus = prev.enabled && normalizeMode(prev.mode) != "recreation"
            if (!prevIsFocus) continue
            val next = nextById[prev.id] ?: return true
            if (!next.enabled) return true
            if (normalizeMode(next.mode) == "recreation") return true
        }
        return false
    }

    /**
     * Applies an edit to an existing schedule window while normalizing fields and
     * preventing weakening of active non-recreation windows under Commitment Lock.
     */
    fun applyWindowEdit(
        windows: List<AndroidScheduleWindow>,
        updated: AndroidScheduleWindow,
        commitmentLocked: Boolean,
        allowance: AndroidAllowanceState = AndroidAllowanceState()
    ): Result<List<AndroidScheduleWindow>> {
        val existing = windows.firstOrNull { it.id == updated.id }
            ?: return Result.failure(IllegalArgumentException("Schedule window not found."))
        val normalizedMode = normalizeMode(updated.mode)
        val cleanName = updated.name.trim().ifEmpty {
            "${normalizedMode.replaceFirstChar { it.uppercase() }} Window"
        }
        val cleanDays = updated.daysOfWeek.filter { it in 1..7 }.toSet().ifEmpty {
            existing.daysOfWeek.filter { it in 1..7 }.toSet().ifEmpty { setOf(1, 2, 3, 4, 5, 6, 7) }
        }
        val normalized = existing.copy(
            name = cleanName,
            mode = normalizedMode,
            daysOfWeek = cleanDays,
            startHour = updated.startHour.coerceIn(0, 23),
            startMinute = updated.startMinute.coerceIn(0, 59),
            endHour = updated.endHour.coerceIn(0, 23),
            endMinute = updated.endMinute.coerceIn(0, 59),
            allDay = updated.allDay,
            enabled = updated.enabled
        )
        val nextWindows = windows.map { if (it.id == existing.id) normalized else it }
        if (commitmentLocked && isWeakeningScheduleChange(windows, nextWindows, allowance, allowance)) {
            return Result.failure(
                IllegalStateException("Cannot disable or downgrade an active focus window while Commitment Lock is active.")
            )
        }
        return Result.success(nextWindows)
    }

    /**
     * Compact, deterministic serialization for SharedPreferences string sets
     * without introducing third-party JSON dependencies.
     */
    fun serializeWindows(windows: List<AndroidScheduleWindow>): Set<String> {
        return windows.map { w ->
            val safeId = w.id.replace("|", "_").trim()
            val safeName = w.name.replace("|", " ").trim().ifEmpty { "Focus Window" }
            val mode = normalizeMode(w.mode)
            val days = w.daysOfWeek.filter { it in 1..7 }.sorted().joinToString(",")
            val allDayFlag = if (w.allDay) "1" else "0"
            val enabledFlag = if (w.enabled) "1" else "0"
            "$safeId|$safeName|$mode|$days|${w.startHour.coerceIn(0, 23)}|${w.startMinute.coerceIn(0, 59)}|${w.endHour.coerceIn(0, 23)}|${w.endMinute.coerceIn(0, 59)}|$allDayFlag|$enabledFlag"
        }.toSet()
    }

    fun deserializeWindows(raw: Set<String>): List<AndroidScheduleWindow> {
        return raw.mapNotNull { entry ->
            val parts = entry.split("|")
            if (parts.size != 10) return@mapNotNull null
            val id = parts[0].trim()
            if (id.isEmpty()) return@mapNotNull null
            val days = parts[3].split(",")
                .mapNotNull { it.trim().toIntOrNull() }
                .filter { it in 1..7 }
                .toSet()
            AndroidScheduleWindow(
                id = id,
                name = parts[1].ifBlank { "Focus Window" },
                mode = normalizeMode(parts[2]),
                daysOfWeek = days.ifEmpty { setOf(1, 2, 3, 4, 5) },
                startHour = (parts[4].toIntOrNull() ?: 9).coerceIn(0, 23),
                startMinute = (parts[5].toIntOrNull() ?: 0).coerceIn(0, 59),
                endHour = (parts[6].toIntOrNull() ?: 17).coerceIn(0, 23),
                endMinute = (parts[7].toIntOrNull() ?: 0).coerceIn(0, 59),
                allDay = parts[8] == "1",
                enabled = parts[9] == "1"
            )
        }.sortedBy { it.id }
    }
}
