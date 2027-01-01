package dev.aperto

import android.content.Context
import android.content.SharedPreferences
import java.time.LocalDate
import java.time.LocalDateTime

data class AndroidAppState(
    val onboardingComplete: Boolean = false,
    val enforcementEnabled: Boolean = true,
    val blockYouTubeShorts: Boolean = true,
    val blockInstagramReels: Boolean = true,
    val blockInstagramExplore: Boolean = true,
    val blockedDomains: Set<String> = setOf("tiktok.com", "twitch.tv", "netflix.com", "facebook.com"),
    val blockedPackages: Set<String> = setOf("com.zhiliaoapp.musically", "tv.twitch.android.app"),
    val scheduleMode: String = "study",
    val dailyAllowanceMinutes: Int = 120,
    val usedAllowanceMinutes: Int = 0,
    val resetHour: Int = 4,
    val resetMinute: Int = 0,
    val lastAllowanceResetDate: String = "",
    val scheduleWindows: List<AndroidScheduleWindow> = emptyList(),
    val commitmentLocked: Boolean = false,
    val commitmentId: String = "",
    val commitmentName: String = "",
    val commitmentEndsAtIso: String = "",
    val temporaryReleaseUntilIso: String = "",
    val trustedPublicKeyHex: String = "",
    val usedNonces: Set<String> = emptySet(),
    val localOnlyPrivacy: Boolean = true,
    val autoResumeOnBoot: Boolean = true,
    val lastBootRecoveryStatus: String = "",
    val goals: List<AndroidGoal> = emptyList(),
    val tasks: List<AndroidTask> = emptyList()
) {
    fun toPolicyConfig(): AndroidPolicyConfig = AndroidPolicyConfig(
        enabled = enforcementEnabled,
        blockYouTubeShorts = blockYouTubeShorts,
        blockInstagramReels = blockInstagramReels,
        blockInstagramExplore = blockInstagramExplore,
        blockedDomains = blockedDomains,
        blockedPackages = blockedPackages
    )

    fun toCommitmentLockState(): CommitmentLockState = CommitmentLockState(
        commitmentId = commitmentId,
        active = commitmentLocked,
        trustedPublicKeyHex = trustedPublicKeyHex,
        endsAtIso = commitmentEndsAtIso,
        temporaryReleaseUntilIso = temporaryReleaseUntilIso,
        usedNonces = usedNonces
    )

    fun toAllowanceState(): AndroidAllowanceState = AndroidAllowanceState(
        dailyLimitMinutes = dailyAllowanceMinutes,
        usedMinutes = usedAllowanceMinutes,
        resetHour = resetHour,
        resetMinute = resetMinute,
        lastResetDate = lastAllowanceResetDate
    )

    fun withAllowanceState(allowance: AndroidAllowanceState): AndroidAppState = copy(
        dailyAllowanceMinutes = allowance.dailyLimitMinutes,
        usedAllowanceMinutes = allowance.usedMinutes,
        resetHour = allowance.resetHour,
        resetMinute = allowance.resetMinute,
        lastAllowanceResetDate = allowance.lastResetDate
    )

    fun evaluateSchedule(now: LocalDateTime = LocalDateTime.now()): ScheduleEvaluation =
        ScheduleEngine.evaluateSchedule(
            windows = scheduleWindows,
            fallbackMode = scheduleMode,
            allowance = toAllowanceState(),
            now = now
        )

    fun isEffectivelyLocked(): Boolean = CommitmentLockVerifier.isEffectivelyLocked(toCommitmentLockState())

    fun toPolicySnapshot(): AndroidPolicySnapshot = AndroidPolicySnapshot(
        enforcementEnabled = enforcementEnabled,
        blockYouTubeShorts = blockYouTubeShorts,
        blockInstagramReels = blockInstagramReels,
        blockInstagramExplore = blockInstagramExplore,
        blockedDomains = blockedDomains,
        blockedPackages = blockedPackages,
        scheduleMode = scheduleMode,
        dailyAllowanceMinutes = dailyAllowanceMinutes,
        usedAllowanceMinutes = usedAllowanceMinutes,
        resetHour = resetHour,
        resetMinute = resetMinute,
        scheduleWindows = scheduleWindows,
        goals = goals,
        tasks = tasks,
        localOnlyPrivacy = localOnlyPrivacy
    )

    /**
     * Applies an imported policy snapshot while intentionally preserving all
     * Commitment Lock metadata (`commitmentLocked`, `commitmentId`,
     * `trustedPublicKeyHex`, `usedNonces`, `temporaryReleaseUntilIso`).
     */
    fun withPolicySnapshot(snapshot: AndroidPolicySnapshot): AndroidAppState = copy(
        enforcementEnabled = snapshot.enforcementEnabled,
        blockYouTubeShorts = snapshot.blockYouTubeShorts,
        blockInstagramReels = snapshot.blockInstagramReels,
        blockInstagramExplore = snapshot.blockInstagramExplore,
        blockedDomains = snapshot.blockedDomains,
        blockedPackages = snapshot.blockedPackages,
        scheduleMode = snapshot.scheduleMode,
        dailyAllowanceMinutes = snapshot.dailyAllowanceMinutes,
        usedAllowanceMinutes = snapshot.usedAllowanceMinutes,
        resetHour = snapshot.resetHour,
        resetMinute = snapshot.resetMinute,
        scheduleWindows = snapshot.scheduleWindows,
        goals = snapshot.goals,
        tasks = snapshot.tasks,
        localOnlyPrivacy = snapshot.localOnlyPrivacy
    )
}

/**
 * Local-only SharedPreferences store for Aperto Android settings, goals, and policy state.
 * Never transmits user browsing history or configuration off-device.
 */
class PolicyStore(context: Context) {
    private val appContext = context.applicationContext
    private val prefs: SharedPreferences =
        context.getSharedPreferences("aperto_policy_v1", Context.MODE_PRIVATE)
    private val analyticsPrefs: SharedPreferences =
        appContext.getSharedPreferences("aperto_analytics_v1", Context.MODE_PRIVATE)

    companion object {
        private val policyLock = Any()
        private val analyticsLock = Any()
    }

    fun load(): AndroidAppState {
        val goals = GoalsEngine.deserializeGoals(
            prefs.getStringSet("goals", emptySet()).orEmpty()
        )
        val tasks = GoalsEngine.deserializeTasks(
            prefs.getStringSet("tasks", emptySet()).orEmpty()
        )

        val defaultDomains = setOf("tiktok.com", "twitch.tv", "netflix.com", "facebook.com")
        val defaultPackages = setOf("com.zhiliaoapp.musically", "tv.twitch.android.app")

        return AndroidAppState(
            onboardingComplete = prefs.getBoolean("onboarding_complete", false),
            enforcementEnabled = prefs.getBoolean("enabled", true),
            blockYouTubeShorts = prefs.getBoolean("yt_shorts", true),
            blockInstagramReels = prefs.getBoolean("ig_reels", true),
            blockInstagramExplore = prefs.getBoolean("ig_explore", true),
            blockedDomains = prefs.getStringSet("blocked_domains", defaultDomains)?.toSet() ?: defaultDomains,
            blockedPackages = prefs.getStringSet("blocked_packages", defaultPackages)?.toSet() ?: defaultPackages,
            scheduleMode = prefs.getString("schedule_mode", "study") ?: "study",
            dailyAllowanceMinutes = prefs.getInt("allowance_limit", 120),
            usedAllowanceMinutes = prefs.getInt("allowance_used", 0),
            resetHour = prefs.getInt("allowance_reset_hour", 4).coerceIn(0, 23),
            resetMinute = prefs.getInt("allowance_reset_minute", 0).coerceIn(0, 59),
            lastAllowanceResetDate = prefs.getString("allowance_last_reset_date", "") ?: "",
            scheduleWindows = ScheduleEngine.deserializeWindows(
                prefs.getStringSet("schedule_windows", emptySet()).orEmpty()
            ),
            commitmentLocked = prefs.getBoolean("commitment_locked", false),
            commitmentId = prefs.getString("commitment_id", "") ?: "",
            commitmentName = prefs.getString("commitment_name", "") ?: "",
            commitmentEndsAtIso = prefs.getString("commitment_ends_at", "") ?: "",
            temporaryReleaseUntilIso = prefs.getString("commitment_temp_release_until", "") ?: "",
            trustedPublicKeyHex = prefs.getString("trusted_pubkey_hex", "") ?: "",
            usedNonces = prefs.getStringSet("commitment_used_nonces", emptySet())?.toSet() ?: emptySet(),
            localOnlyPrivacy = prefs.getBoolean("local_only_privacy", true),
            autoResumeOnBoot = prefs.getBoolean("auto_resume_on_boot", true),
            lastBootRecoveryStatus = prefs.getString("last_boot_recovery_status", "") ?: "",
            goals = goals,
            tasks = tasks
        )
    }

    fun save(state: AndroidAppState) {
        val encodedGoals = GoalsEngine.serializeGoals(state.goals)
        val encodedTasks = GoalsEngine.serializeTasks(state.tasks)

        prefs.edit()
            .putBoolean("onboarding_complete", state.onboardingComplete)
            .putBoolean("enabled", state.enforcementEnabled)
            .putBoolean("yt_shorts", state.blockYouTubeShorts)
            .putBoolean("ig_reels", state.blockInstagramReels)
            .putBoolean("ig_explore", state.blockInstagramExplore)
            .putStringSet("blocked_domains", state.blockedDomains)
            .putStringSet("blocked_packages", state.blockedPackages)
            .putString("schedule_mode", state.scheduleMode)
            .putInt("allowance_limit", state.dailyAllowanceMinutes)
            .putInt("allowance_used", state.usedAllowanceMinutes)
            .putInt("allowance_reset_hour", state.resetHour.coerceIn(0, 23))
            .putInt("allowance_reset_minute", state.resetMinute.coerceIn(0, 59))
            .putString("allowance_last_reset_date", state.lastAllowanceResetDate)
            .putStringSet("schedule_windows", ScheduleEngine.serializeWindows(state.scheduleWindows))
            .putBoolean("commitment_locked", state.commitmentLocked)
            .putString("commitment_id", state.commitmentId)
            .putString("commitment_name", state.commitmentName)
            .putString("commitment_ends_at", state.commitmentEndsAtIso)
            .putString("commitment_temp_release_until", state.temporaryReleaseUntilIso)
            .putString("trusted_pubkey_hex", state.trustedPublicKeyHex)
            .putStringSet("commitment_used_nonces", state.usedNonces)
            .putBoolean("local_only_privacy", state.localOnlyPrivacy)
            .putBoolean("auto_resume_on_boot", state.autoResumeOnBoot)
            .putString("last_boot_recovery_status", state.lastBootRecoveryStatus)
            .putStringSet("goals", encodedGoals)
            .putStringSet("tasks", encodedTasks)
            .apply()
    }

    fun recordBootRecoveryStatus(status: String) {
        prefs.edit().putString("last_boot_recovery_status", status.trim()).apply()
    }

    /**
     * Atomically evaluates a Flexible Mode snooze request against the persisted
     * policy and Commitment Lock state, persisting the updated daily allowance
     * when granted.
     */
    fun tryConsumeSnoozeAllowance(
        blockedPackage: String,
        requestedMinutes: Int = 5,
        now: LocalDateTime = LocalDateTime.now()
    ): SnoozeAllowanceDecision = synchronized(policyLock) {
        val current = load()
        val decision = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = blockedPackage,
            commitmentLocked = current.isEffectivelyLocked(),
            allowance = current.toAllowanceState(),
            windows = current.scheduleWindows,
            fallbackMode = current.scheduleMode,
            requestedMinutes = requestedMinutes,
            now = now
        )
        if (decision.allowed) {
            save(current.withAllowanceState(decision.updatedAllowance))
        }
        decision
    }

    fun loadAnalytics(): AnalyticsSnapshot = synchronized(analyticsLock) {
        val daily = AnalyticsEngine.deserializeDaily(
            analyticsPrefs.getStringSet("daily_buckets", emptySet()).orEmpty()
        )
        val targets = AnalyticsEngine.deserializeTargets(
            analyticsPrefs.getStringSet("target_counts", emptySet()).orEmpty()
        )
        AnalyticsSnapshot(daily = daily, targetCounts = targets)
    }

    fun recordBlockEvent(
        category: BlockCategory,
        target: String,
        date: LocalDate = LocalDate.now()
    ) {
        synchronized(analyticsLock) {
            val current = loadAnalytics()
            val updated = AnalyticsEngine.recordBlock(
                snapshot = current,
                category = category,
                target = target,
                date = date
            )
            analyticsPrefs.edit()
                .putStringSet("daily_buckets", AnalyticsEngine.serializeDaily(updated.daily))
                .putStringSet("target_counts", AnalyticsEngine.serializeTargets(updated.targetCounts))
                .apply()
        }
    }

    fun clearAnalytics() {
        synchronized(analyticsLock) {
            analyticsPrefs.edit()
                .remove("daily_buckets")
                .remove("target_counts")
                .apply()
        }
    }
}
