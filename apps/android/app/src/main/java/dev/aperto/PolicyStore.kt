package dev.aperto

import android.content.Context
import android.content.SharedPreferences

data class AndroidGoal(
    val id: String,
    val title: String,
    val completed: Boolean = false
)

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
    val commitmentLocked: Boolean = false,
    val commitmentId: String = "",
    val commitmentName: String = "",
    val commitmentEndsAtIso: String = "",
    val temporaryReleaseUntilIso: String = "",
    val trustedPublicKeyHex: String = "",
    val usedNonces: Set<String> = emptySet(),
    val localOnlyPrivacy: Boolean = true,
    val goals: List<AndroidGoal> = emptyList()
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

    fun isEffectivelyLocked(): Boolean = CommitmentLockVerifier.isEffectivelyLocked(toCommitmentLockState())
}

/**
 * Local-only SharedPreferences store for Aperto Android settings, goals, and policy state.
 * Never transmits user browsing history or configuration off-device.
 */
class PolicyStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("aperto_policy_v1", Context.MODE_PRIVATE)

    fun load(): AndroidAppState {
        val rawGoals = prefs.getStringSet("goals", emptySet()).orEmpty()
        val goals = rawGoals.mapNotNull { entry ->
            val parts = entry.split("|", limit = 3)
            if (parts.size == 3) {
                AndroidGoal(id = parts[0], completed = parts[1] == "1", title = parts[2])
            } else {
                null
            }
        }.sortedBy { it.id }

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
            commitmentLocked = prefs.getBoolean("commitment_locked", false),
            commitmentId = prefs.getString("commitment_id", "") ?: "",
            commitmentName = prefs.getString("commitment_name", "") ?: "",
            commitmentEndsAtIso = prefs.getString("commitment_ends_at", "") ?: "",
            temporaryReleaseUntilIso = prefs.getString("commitment_temp_release_until", "") ?: "",
            trustedPublicKeyHex = prefs.getString("trusted_pubkey_hex", "") ?: "",
            usedNonces = prefs.getStringSet("commitment_used_nonces", emptySet())?.toSet() ?: emptySet(),
            localOnlyPrivacy = prefs.getBoolean("local_only_privacy", true),
            goals = goals
        )
    }

    fun save(state: AndroidAppState) {
        val encodedGoals = state.goals.map { g ->
            val flag = if (g.completed) "1" else "0"
            "${g.id}|$flag|${g.title.replace("|", " ")}"
        }.toSet()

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
            .putBoolean("commitment_locked", state.commitmentLocked)
            .putString("commitment_id", state.commitmentId)
            .putString("commitment_name", state.commitmentName)
            .putString("commitment_ends_at", state.commitmentEndsAtIso)
            .putString("commitment_temp_release_until", state.temporaryReleaseUntilIso)
            .putString("trusted_pubkey_hex", state.trustedPublicKeyHex)
            .putStringSet("commitment_used_nonces", state.usedNonces)
            .putBoolean("local_only_privacy", state.localOnlyPrivacy)
            .putStringSet("goals", encodedGoals)
            .apply()
    }
}
