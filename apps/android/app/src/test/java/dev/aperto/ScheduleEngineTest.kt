package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class ScheduleEngineTest {
    @Test
    fun computesBudgetDayKeyAroundResetBoundary() {
        val beforeReset = LocalDateTime.of(2027, 1, 2, 3, 59)
        val atReset = LocalDateTime.of(2027, 1, 2, 4, 0)

        assertEquals("2027-01-01", ScheduleEngine.formatBudgetDayKey(beforeReset, 4, 0))
        assertEquals("2027-01-02", ScheduleEngine.formatBudgetDayKey(atReset, 4, 0))
    }

    @Test
    fun rollsOverDailyAllowanceOnlyWhenBudgetDayAdvances() {
        val state = AndroidAllowanceState(
            dailyLimitMinutes = 90,
            usedMinutes = 75,
            resetHour = 4,
            resetMinute = 0,
            lastResetDate = "2027-01-01"
        )

        val (sameDay, didResetSame) = ScheduleEngine.rolloverAllowanceIfNeeded(
            state,
            LocalDateTime.of(2027, 1, 2, 2, 30)
        )
        assertFalse(didResetSame)
        assertEquals(75, sameDay.usedMinutes)
        assertEquals("2027-01-01", sameDay.lastResetDate)

        val (nextDay, didResetNext) = ScheduleEngine.rolloverAllowanceIfNeeded(
            state,
            LocalDateTime.of(2027, 1, 2, 4, 15)
        )
        assertTrue(didResetNext)
        assertEquals(0, nextDay.usedMinutes)
        assertEquals("2027-01-02", nextDay.lastResetDate)
    }

    @Test
    fun evaluatesSameDayAllDayAndOvernightWindows() {
        val morningStudy = AndroidScheduleWindow(
            id = "w1",
            name = "Morning Deep Work",
            mode = "study",
            daysOfWeek = setOf(1, 2, 3, 4, 5), // Mon-Fri
            startHour = 9,
            startMinute = 0,
            endHour = 12,
            endMinute = 0
        )
        val sleepBlock = AndroidScheduleWindow(
            id = "w2",
            name = "Sleep Guard",
            mode = "work",
            daysOfWeek = setOf(1, 2, 3, 4, 5, 6, 7),
            startHour = 22,
            startMinute = 0,
            endHour = 6,
            endMinute = 0
        )
        val sundayAllDay = AndroidScheduleWindow(
            id = "w3",
            name = "Sunday Reset",
            mode = "recreation",
            daysOfWeek = setOf(7),
            allDay = true
        )

        // Monday 2027-01-04 10:00
        assertTrue(ScheduleEngine.isWindowActive(morningStudy, LocalDateTime.of(2027, 1, 4, 10, 0)))
        assertFalse(ScheduleEngine.isWindowActive(morningStudy, LocalDateTime.of(2027, 1, 4, 12, 0)))
        // Saturday 2027-01-02 10:00
        assertFalse(ScheduleEngine.isWindowActive(morningStudy, LocalDateTime.of(2027, 1, 2, 10, 0)))

        // Overnight window: late night & early morning
        assertTrue(ScheduleEngine.isWindowActive(sleepBlock, LocalDateTime.of(2027, 1, 4, 23, 15)))
        assertTrue(ScheduleEngine.isWindowActive(sleepBlock, LocalDateTime.of(2027, 1, 5, 5, 59)))
        assertFalse(ScheduleEngine.isWindowActive(sleepBlock, LocalDateTime.of(2027, 1, 5, 6, 0)))

        // All-day Sunday (2027-01-03 is Sunday)
        assertTrue(ScheduleEngine.isWindowActive(sundayAllDay, LocalDateTime.of(2027, 1, 3, 15, 0)))
        assertFalse(ScheduleEngine.isWindowActive(sundayAllDay, LocalDateTime.of(2027, 1, 4, 15, 0)))
        assertFalse(ScheduleEngine.isWindowActive(sundayAllDay.copy(enabled = false), LocalDateTime.of(2027, 1, 3, 15, 0)))
    }

    @Test
    fun overlappingWindowsPreferFocusOverRecreation() {
        val recreation = AndroidScheduleWindow(
            id = "r1",
            name = "Evening Break",
            mode = "recreation",
            daysOfWeek = setOf(1),
            startHour = 18,
            startMinute = 0,
            endHour = 21,
            endMinute = 0
        )
        val study = AndroidScheduleWindow(
            id = "s1",
            name = "Exam Sprint",
            mode = "study",
            daysOfWeek = setOf(1),
            startHour = 19,
            startMinute = 0,
            endHour = 20,
            endMinute = 0
        )
        val now = LocalDateTime.of(2027, 1, 4, 19, 30) // Monday
        val eval = ScheduleEngine.evaluateSchedule(
            windows = listOf(recreation, study),
            fallbackMode = "recreation",
            allowance = AndroidAllowanceState(dailyLimitMinutes = 60, usedMinutes = 10, lastResetDate = "2027-01-04"),
            now = now
        )
        assertEquals("study", eval.activeMode)
        assertNotNull(eval.activeWindow)
        assertEquals("s1", eval.activeWindow?.id)
        assertEquals(50, eval.remainingMinutes)
        assertFalse(eval.allowanceExhausted)

        val noMatch = ScheduleEngine.evaluateSchedule(
            windows = listOf(study),
            fallbackMode = "work",
            allowance = AndroidAllowanceState(dailyLimitMinutes = 60, usedMinutes = 60, lastResetDate = "2027-01-04"),
            now = LocalDateTime.of(2027, 1, 4, 14, 0)
        )
        assertEquals("work", noMatch.activeMode)
        assertNull(noMatch.activeWindow)
        assertTrue(noMatch.allowanceExhausted)
    }

    @Test
    fun consumeAllowanceValidatesBoundsAndRollsOverFirst() {
        val stale = AndroidAllowanceState(
            dailyLimitMinutes = 30,
            usedMinutes = 30,
            resetHour = 4,
            resetMinute = 0,
            lastResetDate = "2027-01-01"
        )
        val invalidZero = ScheduleEngine.consumeAllowance(stale, 0, now = LocalDateTime.of(2027, 1, 2, 10, 0))
        assertTrue(invalidZero.isFailure)
        val invalidTooLarge = ScheduleEngine.consumeAllowance(stale, 1441, now = LocalDateTime.of(2027, 1, 2, 10, 0))
        assertTrue(invalidTooLarge.isFailure)

        val consumed = ScheduleEngine.consumeAllowance(
            allowance = stale,
            minutes = 15,
            now = LocalDateTime.of(2027, 1, 2, 10, 0)
        ).getOrThrow()
        assertTrue(consumed.didReset)
        assertEquals(15, consumed.allowance.usedMinutes)
        assertEquals(15, consumed.remainingMinutes)
        assertEquals("2027-01-02", consumed.allowance.lastResetDate)

        val exhausted = ScheduleEngine.consumeAllowance(
            allowance = consumed.allowance,
            minutes = 20,
            now = LocalDateTime.of(2027, 1, 2, 10, 30)
        ).getOrThrow()
        assertFalse(exhausted.didReset)
        assertEquals(35, exhausted.allowance.usedMinutes)
        assertEquals(0, exhausted.remainingMinutes)
        assertTrue(exhausted.allowanceExhausted)
    }

    @Test
    fun detectsWeakeningScheduleChangesUnderCommitmentLock() {
        val focus = AndroidScheduleWindow(id = "w1", name = "Deep Work", mode = "study", enabled = true)
        val allowance = AndroidAllowanceState(dailyLimitMinutes = 60, usedMinutes = 20)

        assertTrue(ScheduleEngine.isWeakeningScheduleChange(listOf(focus), listOf(focus), allowance, allowance.copy(dailyLimitMinutes = 90)))
        assertTrue(ScheduleEngine.isWeakeningScheduleChange(listOf(focus), listOf(focus), allowance, allowance.copy(usedMinutes = 10)))
        assertTrue(ScheduleEngine.isWeakeningScheduleChange(listOf(focus), emptyList(), allowance, allowance))
        assertTrue(ScheduleEngine.isWeakeningScheduleChange(listOf(focus), listOf(focus.copy(enabled = false)), allowance, allowance))
        assertTrue(ScheduleEngine.isWeakeningScheduleChange(listOf(focus), listOf(focus.copy(mode = "recreation")), allowance, allowance))

        // Tightening changes are allowed
        val extraFocus = AndroidScheduleWindow(id = "w2", name = "Evening Reading", mode = "study", enabled = true)
        assertFalse(
            ScheduleEngine.isWeakeningScheduleChange(
                listOf(focus),
                listOf(focus, extraFocus),
                allowance,
                allowance.copy(dailyLimitMinutes = 45, usedMinutes = 25)
            )
        )
    }

    @Test
    fun serializesAndDeserializesWindowsSafely() {
        val windows = listOf(
            AndroidScheduleWindow(
                id = "a1",
                name = "Study|Block",
                mode = "study",
                daysOfWeek = setOf(1, 3, 5),
                startHour = 8,
                startMinute = 30,
                endHour = 11,
                endMinute = 45,
                allDay = false,
                enabled = true
            ),
            AndroidScheduleWindow(
                id = "b2",
                name = "Night Guard",
                mode = "work",
                daysOfWeek = setOf(1, 2, 3, 4, 5, 6, 7),
                startHour = 22,
                startMinute = 0,
                endHour = 6,
                endMinute = 0,
                allDay = false,
                enabled = false
            )
        )
        val decoded = ScheduleEngine.deserializeWindows(ScheduleEngine.serializeWindows(windows))
        assertEquals(2, decoded.size)
        assertEquals("Study Block", decoded[0].name)
        assertEquals(setOf(1, 3, 5), decoded[0].daysOfWeek)
        assertEquals(8, decoded[0].startHour)
        assertEquals(30, decoded[0].startMinute)
        assertFalse(decoded[1].enabled)
    }

    @Test
    fun resolvesEffectiveEnforcementForModesAllowanceAndCommitmentLock() {
        val mondayMorning = LocalDateTime.of(2027, 1, 4, 10, 0)
        val mondayEvening = LocalDateTime.of(2027, 1, 4, 19, 0)
        val studyWindow = AndroidScheduleWindow(
            id = "s1",
            name = "Morning Study",
            mode = "study",
            daysOfWeek = setOf(1, 2, 3, 4, 5),
            startHour = 9,
            startMinute = 0,
            endHour = 12,
            endMinute = 0
        )
        val recreationWindow = AndroidScheduleWindow(
            id = "r1",
            name = "Evening Break",
            mode = "recreation",
            daysOfWeek = setOf(1, 2, 3, 4, 5),
            startHour = 18,
            startMinute = 0,
            endHour = 21,
            endMinute = 0
        )
        val remainingAllowance = AndroidAllowanceState(
            dailyLimitMinutes = 60,
            usedMinutes = 15,
            resetHour = 4,
            resetMinute = 0,
            lastResetDate = "2027-01-04"
        )
        val exhaustedAllowance = remainingAllowance.copy(usedMinutes = 60)

        // Focus window enforces even with remaining recreation allowance
        val duringStudy = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = true,
            windows = listOf(studyWindow, recreationWindow),
            fallbackMode = "recreation",
            allowance = remainingAllowance,
            commitmentLocked = false,
            now = mondayMorning
        )
        assertTrue(duringStudy.shouldEnforce)
        assertEquals("study", duringStudy.activeMode)
        assertTrue(duringStudy.reason.contains("Morning Study"))
        assertTrue(ScheduleEngine.formatEnforcementSummary(duringStudy).startsWith("Enforcing — "))

        // Recreation window relaxes enforcement while allowance remains
        val duringBreak = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = true,
            windows = listOf(studyWindow, recreationWindow),
            fallbackMode = "study",
            allowance = remainingAllowance,
            commitmentLocked = true,
            now = mondayEvening
        )
        assertFalse(duringBreak.shouldEnforce)
        assertEquals("recreation", duringBreak.activeMode)
        assertEquals(45, duringBreak.remainingMinutes)
        assertTrue(duringBreak.reason.contains("45m left"))
        assertTrue(ScheduleEngine.formatEnforcementSummary(duringBreak).startsWith("Relaxed — "))

        // Recreation window re-engages enforcement once daily allowance is exhausted
        val breakExhausted = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = true,
            windows = listOf(recreationWindow),
            fallbackMode = "study",
            allowance = exhaustedAllowance,
            commitmentLocked = false,
            now = mondayEvening
        )
        assertTrue(breakExhausted.shouldEnforce)
        assertTrue(breakExhausted.allowanceExhausted)
        assertEquals("Daily recreation allowance exhausted", breakExhausted.reason)

        // Budget-day rollover resets exhausted allowance and relaxes recreation window again
        val nextDayEvening = LocalDateTime.of(2027, 1, 5, 19, 0)
        val afterRollover = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = true,
            windows = listOf(recreationWindow),
            fallbackMode = "study",
            allowance = exhaustedAllowance,
            commitmentLocked = false,
            now = nextDayEvening
        )
        assertFalse(afterRollover.shouldEnforce)
        assertFalse(afterRollover.allowanceExhausted)
        assertEquals(60, afterRollover.remainingMinutes)

        // Disabled filtering pauses enforcement when unlocked, but Commitment Lock still enforces
        val paused = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = false,
            windows = listOf(studyWindow),
            fallbackMode = "study",
            allowance = remainingAllowance,
            commitmentLocked = false,
            now = mondayMorning
        )
        assertFalse(paused.shouldEnforce)
        assertEquals("Filtering paused", paused.reason)

        val lockedGuard = ScheduleEngine.resolveEffectiveEnforcement(
            configEnabled = false,
            windows = listOf(studyWindow),
            fallbackMode = "study",
            allowance = remainingAllowance,
            commitmentLocked = true,
            now = mondayMorning
        )
        assertTrue(lockedGuard.shouldEnforce)
        assertEquals("Commitment Lock active", lockedGuard.reason)
    }

    @Test
    fun appliesWindowEditsAndGuardsWeakeningUnderLock() {
        val original = AndroidScheduleWindow(
            id = "w1",
            name = "Morning Study",
            mode = "study",
            daysOfWeek = setOf(1, 2, 3, 4, 5),
            startHour = 9,
            startMinute = 0,
            endHour = 12,
            endMinute = 0,
            allDay = false,
            enabled = true
        )

        // Normal unlocked edit updates fields and normalizes blank name
        val edited = ScheduleEngine.applyWindowEdit(
            windows = listOf(original),
            updated = original.copy(name = "  ", mode = "work", startHour = 8, endHour = 17, daysOfWeek = setOf(1, 3, 5)),
            commitmentLocked = false
        ).getOrThrow()
        assertEquals(1, edited.size)
        assertEquals("Work Window", edited[0].name)
        assertEquals("work", edited[0].mode)
        assertEquals(8, edited[0].startHour)
        assertEquals(17, edited[0].endHour)
        assertEquals(setOf(1, 3, 5), edited[0].daysOfWeek)

        // Locked edit rejects downgrading active focus window to recreation
        val downgradeAttempt = ScheduleEngine.applyWindowEdit(
            windows = listOf(original),
            updated = original.copy(mode = "recreation"),
            commitmentLocked = true
        )
        assertTrue(downgradeAttempt.isFailure)

        // Locked edit rejects disabling active focus window
        val disableAttempt = ScheduleEngine.applyWindowEdit(
            windows = listOf(original),
            updated = original.copy(enabled = false),
            commitmentLocked = true
        )
        assertTrue(disableAttempt.isFailure)

        // Locked edit permits renaming / tightening focus window
        val renameAttempt = ScheduleEngine.applyWindowEdit(
            windows = listOf(original),
            updated = original.copy(name = "Deep Study", mode = "work", endHour = 13),
            commitmentLocked = true
        ).getOrThrow()
        assertEquals("Deep Study", renameAttempt[0].name)
        assertEquals("work", renameAttempt[0].mode)
        assertEquals(13, renameAttempt[0].endHour)

        // Missing window ID fails cleanly
        val missingAttempt = ScheduleEngine.applyWindowEdit(
            windows = listOf(original),
            updated = original.copy(id = "missing"),
            commitmentLocked = false
        )
        assertTrue(missingAttempt.isFailure)
    }
}
