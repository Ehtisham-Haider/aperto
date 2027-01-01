package dev.aperto

import java.util.Locale

data class AndroidMilestone(
    val id: String,
    val title: String,
    val completed: Boolean = false
)

data class AndroidGoal(
    val id: String,
    val title: String,
    val completed: Boolean = false,
    val category: String = "focus",
    val milestones: List<AndroidMilestone> = emptyList()
)

data class AndroidTask(
    val id: String,
    val title: String,
    val cadence: String = "daily",
    val goalId: String = "",
    val completed: Boolean = false
)

data class GoalProgressSummary(
    val totalGoals: Int,
    val completedGoals: Int,
    val totalMilestones: Int,
    val completedMilestones: Int,
    val totalTasks: Int,
    val completedTasks: Int,
    val dailyTasksCompleted: Int,
    val dailyTasksTotal: Int,
    val weeklyTasksCompleted: Int,
    val weeklyTasksTotal: Int,
    val monthlyTasksCompleted: Int,
    val monthlyTasksTotal: Int,
    val onceTasksCompleted: Int,
    val onceTasksTotal: Int
)

/**
 * Pure Kotlin goals, milestones, and cadenced tasks engine mirroring
 * `@aperto/core` and `@aperto/desktop`.
 *
 * Uses zero Android framework or third-party JSON dependencies so it compiles
 * and runs directly under standalone kotlinc/JUnit in CI.
 */
object GoalsEngine {
    val VALID_CADENCES: Set<String> = setOf("daily", "weekly", "monthly", "once")
    val VALID_CATEGORIES: Set<String> = setOf("focus", "study", "work", "health", "creative", "personal")

    fun normalizeCadence(cadence: String): String {
        val clean = cadence.trim().lowercase(Locale.ROOT)
        return if (clean in VALID_CADENCES) clean else "daily"
    }

    fun normalizeCategory(category: String): String {
        val clean = category.trim().lowercase(Locale.ROOT)
        return if (clean in VALID_CATEGORIES) clean else "focus"
    }

    fun milestoneProgress(goal: AndroidGoal): Pair<Int, Int> {
        val done = goal.milestones.count { it.completed }
        return done to goal.milestones.size
    }

    fun addMilestone(
        goals: List<AndroidGoal>,
        goalId: String,
        milestoneId: String,
        title: String
    ): List<AndroidGoal> {
        val cleanTitle = title.trim()
        if (cleanTitle.isEmpty()) return goals
        return goals.map { goal ->
            if (goal.id == goalId) {
                goal.copy(milestones = goal.milestones + AndroidMilestone(id = milestoneId, title = cleanTitle))
            } else {
                goal
            }
        }
    }

    fun toggleMilestone(
        goals: List<AndroidGoal>,
        goalId: String,
        milestoneId: String,
        completed: Boolean
    ): List<AndroidGoal> {
        return goals.map { goal ->
            if (goal.id == goalId) {
                goal.copy(
                    milestones = goal.milestones.map { m ->
                        if (m.id == milestoneId) m.copy(completed = completed) else m
                    }
                )
            } else {
                goal
            }
        }
    }

    fun removeMilestone(
        goals: List<AndroidGoal>,
        goalId: String,
        milestoneId: String
    ): List<AndroidGoal> {
        return goals.map { goal ->
            if (goal.id == goalId) {
                goal.copy(milestones = goal.milestones.filterNot { it.id == milestoneId })
            } else {
                goal
            }
        }
    }

    fun deleteGoalAndUnlinkTasks(
        goals: List<AndroidGoal>,
        tasks: List<AndroidTask>,
        goalId: String
    ): Pair<List<AndroidGoal>, List<AndroidTask>> {
        val remainingGoals = goals.filterNot { it.id == goalId }
        val updatedTasks = tasks.map { task ->
            if (task.goalId == goalId) task.copy(goalId = "") else task
        }
        return remainingGoals to updatedTasks
    }

    fun tasksForCadence(tasks: List<AndroidTask>, cadence: String): List<AndroidTask> {
        val clean = cadence.trim().lowercase(Locale.ROOT)
        if (clean.isEmpty() || clean == "all") return tasks
        val normalized = normalizeCadence(clean)
        return tasks.filter { normalizeCadence(it.cadence) == normalized }
    }

    fun tasksForGoal(tasks: List<AndroidTask>, goalId: String): List<AndroidTask> {
        if (goalId.isBlank()) return emptyList()
        return tasks.filter { it.goalId == goalId }
    }

    fun buildProgressSummary(goals: List<AndroidGoal>, tasks: List<AndroidTask>): GoalProgressSummary {
        val totalMilestones = goals.sumOf { it.milestones.size }
        val completedMilestones = goals.sumOf { g -> g.milestones.count { it.completed } }

        fun countByCadence(cadence: String): Pair<Int, Int> {
            val matching = tasks.filter { normalizeCadence(it.cadence) == cadence }
            return matching.count { it.completed } to matching.size
        }

        val (dailyDone, dailyTotal) = countByCadence("daily")
        val (weeklyDone, weeklyTotal) = countByCadence("weekly")
        val (monthlyDone, monthlyTotal) = countByCadence("monthly")
        val (onceDone, onceTotal) = countByCadence("once")

        return GoalProgressSummary(
            totalGoals = goals.size,
            completedGoals = goals.count { it.completed },
            totalMilestones = totalMilestones,
            completedMilestones = completedMilestones,
            totalTasks = tasks.size,
            completedTasks = tasks.count { it.completed },
            dailyTasksCompleted = dailyDone,
            dailyTasksTotal = dailyTotal,
            weeklyTasksCompleted = weeklyDone,
            weeklyTasksTotal = weeklyTotal,
            monthlyTasksCompleted = monthlyDone,
            monthlyTasksTotal = monthlyTotal,
            onceTasksCompleted = onceDone,
            onceTasksTotal = onceTotal
        )
    }

    fun formatProgressReviewMarkdown(
        goals: List<AndroidGoal>,
        tasks: List<AndroidTask>,
        allowanceRemainingMinutes: Int,
        dailyLimitMinutes: Int,
        effectivelyLocked: Boolean,
        lockName: String = "",
        weeklyAnalytics: AnalyticsSummary? = null,
        monthlyAnalytics: AnalyticsSummary? = null
    ): String {
        val summary = buildProgressSummary(goals, tasks)
        val sb = StringBuilder()
        sb.appendLine("# Aperto Progress Review")
        sb.appendLine()
        sb.appendLine("## Summary")
        sb.appendLine("- Goals: ${summary.completedGoals} / ${summary.totalGoals} completed")
        sb.appendLine("- Milestones: ${summary.completedMilestones} / ${summary.totalMilestones} completed")
        sb.appendLine("- Tasks: ${summary.completedTasks} / ${summary.totalTasks} completed")
        sb.appendLine("  - Daily: ${summary.dailyTasksCompleted}/${summary.dailyTasksTotal}")
        sb.appendLine("  - Weekly: ${summary.weeklyTasksCompleted}/${summary.weeklyTasksTotal}")
        sb.appendLine("  - Monthly: ${summary.monthlyTasksCompleted}/${summary.monthlyTasksTotal}")
        sb.appendLine("  - Once: ${summary.onceTasksCompleted}/${summary.onceTasksTotal}")
        sb.appendLine("- Recreation Allowance Remaining: ${allowanceRemainingMinutes}m / ${dailyLimitMinutes}m")
        val lockText = if (effectivelyLocked) {
            "Active (${lockName.ifBlank { "Commitment Lock" }})"
        } else {
            "Flexible Mode"
        }
        sb.appendLine("- Commitment Lock: $lockText")
        if (weeklyAnalytics != null || monthlyAnalytics != null) {
            sb.appendLine()
            sb.appendLine("## Focus Analytics (Local)")
            fun appendAnalyticsWindow(label: String, stats: AnalyticsSummary) {
                val avgText = String.format(Locale.US, "%.1f", stats.dailyAverage)
                sb.appendLine(
                    "- $label: ${stats.totalBlocked} blocks " +
                        "(DNS ${stats.dnsBlocked}, App ${stats.appBlocked}, Surface ${stats.surfaceBlocked}) • " +
                        "avg $avgText/day"
                )
                if (stats.peakDate != null && stats.peakCount > 0L) {
                    sb.appendLine("  - Peak day: ${stats.peakDate} (${stats.peakCount} blocks)")
                }
            }
            weeklyAnalytics?.let { appendAnalyticsWindow("Last ${it.rangeDays} days", it) }
            monthlyAnalytics?.let { appendAnalyticsWindow("Last ${it.rangeDays} days", it) }
            val topTargets = (monthlyAnalytics ?: weeklyAnalytics)?.breakdown.orEmpty().take(5)
            if (topTargets.isEmpty()) {
                sb.appendLine("- Top blocked targets: none recorded yet.")
            } else {
                sb.appendLine("- Top blocked targets:")
                for (entry in topTargets) {
                    val catLabel = entry.category?.label ?: "Other"
                    sb.appendLine("  - ${entry.label} [$catLabel]: ${entry.count} (${entry.sharePercent}%)")
                }
            }
        }
        sb.appendLine()
        sb.appendLine("## Goals & Milestones")
        if (goals.isEmpty()) {
            sb.appendLine("- No goals recorded.")
        } else {
            for (goal in goals) {
                val box = if (goal.completed) "[x]" else "[ ]"
                val (mDone, mTotal) = milestoneProgress(goal)
                val cat = normalizeCategory(goal.category)
                sb.appendLine("- $box **${goal.title}** ($cat) — $mDone/$mTotal milestones")
                for (m in goal.milestones) {
                    val mBox = if (m.completed) "[x]" else "[ ]"
                    sb.appendLine("  - $mBox ${m.title}")
                }
            }
        }
        sb.appendLine()
        sb.appendLine("## Tasks")
        if (tasks.isEmpty()) {
            sb.appendLine("- No tasks recorded.")
        } else {
            val goalNames = goals.associate { it.id to it.title }
            for (task in tasks) {
                val box = if (task.completed) "[x]" else "[ ]"
                val cadence = normalizeCadence(task.cadence)
                val linkedGoal = goalNames[task.goalId]?.let { " -> $it" } ?: ""
                sb.appendLine("- $box ${task.title} [$cadence]$linkedGoal")
            }
        }
        return sb.toString().trimEnd()
    }

    internal fun escapeField(value: String): String {
        val sb = StringBuilder(value.length)
        for (ch in value) {
            when (ch) {
                '%' -> sb.append("%25")
                '|' -> sb.append("%7C")
                ';' -> sb.append("%3B")
                ':' -> sb.append("%3A")
                ',' -> sb.append("%2C")
                '\n' -> sb.append("%0A")
                '\r' -> sb.append("%0D")
                else -> sb.append(ch)
            }
        }
        return sb.toString()
    }

    internal fun unescapeField(value: String): String {
        if ('%' !in value) return value
        val sb = StringBuilder(value.length)
        var i = 0
        while (i < value.length) {
            if (value[i] == '%' && i + 2 < value.length) {
                val code = value.substring(i + 1, i + 3).uppercase(Locale.ROOT)
                val decoded = when (code) {
                    "25" -> '%'
                    "7C" -> '|'
                    "3B" -> ';'
                    "3A" -> ':'
                    "2C" -> ','
                    "0A" -> '\n'
                    "0D" -> '\r'
                    else -> null
                }
                if (decoded != null) {
                    sb.append(decoded)
                    i += 3
                    continue
                }
            }
            sb.append(value[i])
            i += 1
        }
        return sb.toString()
    }

    fun serializeGoals(goals: List<AndroidGoal>): Set<String> {
        return goals.mapNotNull { goal ->
            val cleanId = goal.id.trim()
            val cleanTitle = goal.title.trim()
            if (cleanId.isEmpty() || cleanTitle.isEmpty()) return@mapNotNull null
            val completedFlag = if (goal.completed) "1" else "0"
            val category = normalizeCategory(goal.category)
            val encodedMilestones = goal.milestones.mapNotNull { m ->
                val mId = m.id.trim()
                val mTitle = m.title.trim()
                if (mId.isEmpty() || mTitle.isEmpty()) return@mapNotNull null
                val mFlag = if (m.completed) "1" else "0"
                "${escapeField(mId)}:$mFlag:${escapeField(mTitle)}"
            }.joinToString(";")
            "v2|${escapeField(cleanId)}|$completedFlag|$category|${escapeField(cleanTitle)}|$encodedMilestones"
        }.toSet()
    }

    fun deserializeGoals(raw: Set<String>): List<AndroidGoal> {
        return raw.mapNotNull { entry ->
            if (entry.startsWith("v2|")) {
                val parts = entry.split("|", limit = 6)
                if (parts.size != 6) return@mapNotNull null
                val id = unescapeField(parts[1]).trim()
                val title = unescapeField(parts[4]).trim()
                if (id.isEmpty() || title.isEmpty()) return@mapNotNull null
                val milestones = if (parts[5].isBlank()) {
                    emptyList()
                } else {
                    parts[5].split(";").mapNotNull { mRaw ->
                        val mParts = mRaw.split(":", limit = 3)
                        if (mParts.size != 3) return@mapNotNull null
                        val mId = unescapeField(mParts[0]).trim()
                        val mTitle = unescapeField(mParts[2]).trim()
                        if (mId.isEmpty() || mTitle.isEmpty()) return@mapNotNull null
                        AndroidMilestone(
                            id = mId,
                            title = mTitle,
                            completed = mParts[1] == "1"
                        )
                    }
                }
                AndroidGoal(
                    id = id,
                    title = title,
                    completed = parts[2] == "1",
                    category = normalizeCategory(parts[3]),
                    milestones = milestones
                )
            } else {
                // Backward-compatible legacy format: id|0|title
                val parts = entry.split("|", limit = 3)
                if (parts.size != 3) return@mapNotNull null
                val id = parts[0].trim()
                val title = parts[2].trim()
                if (id.isEmpty() || title.isEmpty()) return@mapNotNull null
                AndroidGoal(
                    id = id,
                    title = title,
                    completed = parts[1] == "1",
                    category = "focus",
                    milestones = emptyList()
                )
            }
        }.sortedBy { it.id }
    }

    fun serializeTasks(tasks: List<AndroidTask>): Set<String> {
        return tasks.mapNotNull { task ->
            val cleanId = task.id.trim()
            val cleanTitle = task.title.trim()
            if (cleanId.isEmpty() || cleanTitle.isEmpty()) return@mapNotNull null
            val completedFlag = if (task.completed) "1" else "0"
            val cadence = normalizeCadence(task.cadence)
            val goalId = task.goalId.trim()
            "t1|${escapeField(cleanId)}|$completedFlag|$cadence|${escapeField(goalId)}|${escapeField(cleanTitle)}"
        }.toSet()
    }

    fun deserializeTasks(raw: Set<String>): List<AndroidTask> {
        return raw.mapNotNull { entry ->
            if (!entry.startsWith("t1|")) return@mapNotNull null
            val parts = entry.split("|", limit = 6)
            if (parts.size != 6) return@mapNotNull null
            val id = unescapeField(parts[1]).trim()
            val title = unescapeField(parts[5]).trim()
            if (id.isEmpty() || title.isEmpty()) return@mapNotNull null
            AndroidTask(
                id = id,
                title = title,
                completed = parts[2] == "1",
                cadence = normalizeCadence(parts[3]),
                goalId = unescapeField(parts[4]).trim()
            )
        }.sortedBy { it.id }
    }
}
