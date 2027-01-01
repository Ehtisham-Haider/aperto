package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GoalsEngineTest {

    @Test
    fun normalizeCadenceAndCategoryFallbackSafely() {
        assertEquals("daily", GoalsEngine.normalizeCadence("DAILY"))
        assertEquals("weekly", GoalsEngine.normalizeCadence(" weekly "))
        assertEquals("monthly", GoalsEngine.normalizeCadence("monthly"))
        assertEquals("once", GoalsEngine.normalizeCadence("once"))
        assertEquals("daily", GoalsEngine.normalizeCadence("unknown"))

        assertEquals("study", GoalsEngine.normalizeCategory("Study"))
        assertEquals("health", GoalsEngine.normalizeCategory(" health "))
        assertEquals("focus", GoalsEngine.normalizeCategory("invalid"))
    }

    @Test
    fun milestoneLifecycleAndProgressWork() {
        val initial = listOf(AndroidGoal(id = "g1", title = "Ship Aperto"))
        val withM1 = GoalsEngine.addMilestone(initial, "g1", "m1", "  Write engine  ")
        val withM2 = GoalsEngine.addMilestone(withM1, "g1", "m2", "Add unit tests")
        val ignoredBlank = GoalsEngine.addMilestone(withM2, "g1", "m3", "   ")
        assertEquals(2, ignoredBlank.first().milestones.size)
        assertEquals("Write engine", ignoredBlank.first().milestones.first().title)

        val toggled = GoalsEngine.toggleMilestone(ignoredBlank, "g1", "m1", true)
        assertEquals(1 to 2, GoalsEngine.milestoneProgress(toggled.first()))
        assertTrue(toggled.first().milestones.first().completed)
        assertFalse(toggled.first().milestones.last().completed)

        val removed = GoalsEngine.removeMilestone(toggled, "g1", "m1")
        assertEquals(0 to 1, GoalsEngine.milestoneProgress(removed.first()))
        assertEquals("m2", removed.first().milestones.single().id)
    }

    @Test
    fun deleteGoalUnlinksAssociatedTasks() {
        val goals = listOf(
            AndroidGoal(id = "g1", title = "Exam prep"),
            AndroidGoal(id = "g2", title = "Fitness")
        )
        val tasks = listOf(
            AndroidTask(id = "t1", title = "Solve practice set", cadence = "daily", goalId = "g1"),
            AndroidTask(id = "t2", title = "Run 5km", cadence = "weekly", goalId = "g2")
        )
        val (nextGoals, nextTasks) = GoalsEngine.deleteGoalAndUnlinkTasks(goals, tasks, "g1")
        assertEquals(listOf("g2"), nextGoals.map { it.id })
        assertEquals("", nextTasks.first { it.id == "t1" }.goalId)
        assertEquals("g2", nextTasks.first { it.id == "t2" }.goalId)
    }

    @Test
    fun tasksFilteringAndSummaryMatchExpectedCounts() {
        val goals = listOf(
            AndroidGoal(
                id = "g1",
                title = "Read 12 books",
                completed = false,
                category = "personal",
                milestones = listOf(
                    AndroidMilestone(id = "m1", title = "Book 1", completed = true),
                    AndroidMilestone(id = "m2", title = "Book 2", completed = false)
                )
            ),
            AndroidGoal(id = "g2", title = "Finish course", completed = true, category = "study")
        )
        val tasks = listOf(
            AndroidTask(id = "t1", title = "Read 20 pages", cadence = "daily", goalId = "g1", completed = true),
            AndroidTask(id = "t2", title = "Review notes", cadence = "daily", goalId = "g2", completed = false),
            AndroidTask(id = "t3", title = "Weekly summary", cadence = "weekly", goalId = "g1", completed = true),
            AndroidTask(id = "t4", title = "Monthly retro", cadence = "monthly", goalId = "", completed = false),
            AndroidTask(id = "t5", title = "Buy lamp", cadence = "once", goalId = "", completed = true)
        )

        assertEquals(5, GoalsEngine.tasksForCadence(tasks, "all").size)
        assertEquals(2, GoalsEngine.tasksForCadence(tasks, "daily").size)
        assertEquals(2, GoalsEngine.tasksForGoal(tasks, "g1").size)

        val summary = GoalsEngine.buildProgressSummary(goals, tasks)
        assertEquals(2, summary.totalGoals)
        assertEquals(1, summary.completedGoals)
        assertEquals(2, summary.totalMilestones)
        assertEquals(1, summary.completedMilestones)
        assertEquals(5, summary.totalTasks)
        assertEquals(3, summary.completedTasks)
        assertEquals(1, summary.dailyTasksCompleted)
        assertEquals(2, summary.dailyTasksTotal)
        assertEquals(1, summary.weeklyTasksCompleted)
        assertEquals(1, summary.weeklyTasksTotal)
        assertEquals(0, summary.monthlyTasksCompleted)
        assertEquals(1, summary.monthlyTasksTotal)
        assertEquals(1, summary.onceTasksCompleted)
        assertEquals(1, summary.onceTasksTotal)
    }

    @Test
    fun serializeAndDeserializeGoalsPreservesSpecialCharactersAndLegacyFormat() {
        val goals = listOf(
            AndroidGoal(
                id = "g1",
                title = "Master C++|Rust: 100%, no;shortcuts",
                completed = true,
                category = "study",
                milestones = listOf(
                    AndroidMilestone(id = "m1", title = "Ch 1: Intro, basics; setup", completed = true),
                    AndroidMilestone(id = "m2", title = "Ch 2|Ownership", completed = false)
                )
            )
        )
        val encoded = GoalsEngine.serializeGoals(goals)
        val decoded = GoalsEngine.deserializeGoals(encoded)
        assertEquals(goals, decoded)

        // Legacy v0 format: id|flag|title
        val legacy = setOf("legacy-1|1|Pass linear algebra", "legacy-2|0|Meditate daily")
        val decodedLegacy = GoalsEngine.deserializeGoals(legacy)
        assertEquals(2, decodedLegacy.size)
        assertEquals("legacy-1", decodedLegacy[0].id)
        assertTrue(decodedLegacy[0].completed)
        assertEquals("focus", decodedLegacy[0].category)
        assertEquals("Pass linear algebra", decodedLegacy[0].title)
        assertFalse(decodedLegacy[1].completed)
    }

    @Test
    fun serializeAndDeserializeTasksRoundTripsSafely() {
        val tasks = listOf(
            AndroidTask(id = "t1", title = "Practice: scales, arpeggios; rhythm|tempo", cadence = "daily", goalId = "g1", completed = true),
            AndroidTask(id = "t2", title = "Plan week", cadence = "weekly", goalId = "", completed = false)
        )
        val encoded = GoalsEngine.serializeTasks(tasks)
        val decoded = GoalsEngine.deserializeTasks(encoded)
        assertEquals(tasks, decoded)
    }

    @Test
    fun markdownReviewIncludesGoalsMilestonesTasksAndLockState() {
        val goals = listOf(
            AndroidGoal(
                id = "g1",
                title = "Build focus habit",
                completed = false,
                category = "focus",
                milestones = listOf(AndroidMilestone(id = "m1", title = "7-day streak", completed = true))
            )
        )
        val tasks = listOf(
            AndroidTask(id = "t1", title = "Deep work block", cadence = "daily", goalId = "g1", completed = true)
        )
        val md = GoalsEngine.formatProgressReviewMarkdown(
            goals = goals,
            tasks = tasks,
            allowanceRemainingMinutes = 45,
            dailyLimitMinutes = 90,
            effectivelyLocked = true,
            lockName = "Exam Sprint"
        )
        assertTrue(md.contains("# Aperto Progress Review"))
        assertTrue(md.contains("Goals: 0 / 1 completed"))
        assertTrue(md.contains("Milestones: 1 / 1 completed"))
        assertTrue(md.contains("Tasks: 1 / 1 completed"))
        assertTrue(md.contains("45m / 90m"))
        assertTrue(md.contains("Active (Exam Sprint)"))
        assertTrue(md.contains("[x] 7-day streak"))
        assertTrue(md.contains("Deep work block [daily] -> Build focus habit"))
    }

    @Test
    fun markdownReviewIncludesLocalAnalyticsWhenProvided() {
        val weekly = AnalyticsSummary(
            rangeDays = 7,
            totalBlocked = 14,
            dnsBlocked = 6,
            appBlocked = 3,
            surfaceBlocked = 5,
            dailyAverage = 2.0,
            peakDate = "2027-01-05",
            peakCount = 6,
            series = emptyList(),
            breakdown = listOf(
                BreakdownEntry(
                    key = "dns|tiktok.com",
                    rawTarget = "tiktok.com",
                    label = "TikTok",
                    category = BlockCategory.DNS,
                    count = 6,
                    sharePercent = 43
                )
            )
        )
        val monthly = weekly.copy(
            rangeDays = 30,
            totalBlocked = 45,
            dnsBlocked = 20,
            appBlocked = 10,
            surfaceBlocked = 15,
            dailyAverage = 1.5,
            peakDate = "2026-12-20",
            peakCount = 9
        )
        val md = GoalsEngine.formatProgressReviewMarkdown(
            goals = emptyList(),
            tasks = emptyList(),
            allowanceRemainingMinutes = 60,
            dailyLimitMinutes = 60,
            effectivelyLocked = false,
            weeklyAnalytics = weekly,
            monthlyAnalytics = monthly
        )
        assertTrue(md.contains("## Focus Analytics (Local)"))
        assertTrue(md.contains("Last 7 days: 14 blocks (DNS 6, App 3, Surface 5) • avg 2.0/day"))
        assertTrue(md.contains("Peak day: 2027-01-05 (6 blocks)"))
        assertTrue(md.contains("Last 30 days: 45 blocks (DNS 20, App 10, Surface 15) • avg 1.5/day"))
        assertTrue(md.contains("TikTok [Website (DNS)]: 6 (43%)"))

        val emptyMd = GoalsEngine.formatProgressReviewMarkdown(
            goals = emptyList(),
            tasks = emptyList(),
            allowanceRemainingMinutes = 60,
            dailyLimitMinutes = 60,
            effectivelyLocked = false,
            weeklyAnalytics = weekly.copy(totalBlocked = 0, breakdown = emptyList(), peakDate = null, peakCount = 0)
        )
        assertTrue(emptyMd.contains("Top blocked targets: none recorded yet."))
    }
}
