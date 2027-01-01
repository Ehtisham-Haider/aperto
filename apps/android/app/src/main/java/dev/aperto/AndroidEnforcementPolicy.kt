package dev.aperto

/**
 * Pure Kotlin enforcement policy helpers for Android's UsageStatsManager app monitor
 * and optional YouTube/Instagram AccessibilityService surface detector.
 * Zero Android SDK dependencies so all rules are unit-tested on the JVM in CI.
 */
data class AccessibilitySurfaceSignal(
    val packageName: String,
    val viewIds: Set<String> = emptySet(),
    val contentDescriptions: Set<String> = emptySet(),
    val texts: Set<String> = emptySet()
)

enum class SurfaceBlockReason(val label: String) {
    NONE(""),
    YOUTUBE_SHORTS("YouTube Shorts"),
    INSTAGRAM_REELS("Instagram Reels"),
    INSTAGRAM_EXPLORE("Instagram Explore")
}

enum class SurfaceMatchKind(val label: String) {
    NONE(""),
    VIEW_ID("view ID"),
    DESCRIPTION("accessibility label")
}

data class SurfaceEvaluationResult(
    val reason: SurfaceBlockReason,
    val matchKind: SurfaceMatchKind = SurfaceMatchKind.NONE
)

/**
 * Pure Kotlin formatting and settings-parsing helpers for optional YouTube/Instagram
 * AccessibilityService diagnostics. Never stores or exposes screen text.
 */
object AccessibilityDiagnostics {
    fun isEnabledInSettingsList(
        enabledServicesSetting: String?,
        packageName: String,
        serviceClassName: String
    ): Boolean {
        val raw = enabledServicesSetting?.trim().orEmpty()
        val pkg = packageName.trim().lowercase()
        val cls = serviceClassName.trim().lowercase()
        if (raw.isEmpty() || pkg.isEmpty() || cls.isEmpty()) return false

        val fullComponent = "$pkg/$cls"
        val shortComponent = if (cls.startsWith("$pkg.")) {
            "$pkg/${cls.removePrefix(pkg)}"
        } else {
            ""
        }

        return raw.split(':')
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
            .any { entry -> entry == fullComponent || (shortComponent.isNotEmpty() && entry == shortComponent) }
    }

    fun formatStatusLabel(isConnected: Boolean, isEnabledInSettings: Boolean): String = when {
        isConnected -> "Connected"
        isEnabledInSettings -> "Enabled (awaiting reconnect)"
        else -> "Not enabled"
    }

    fun formatActiveProtections(config: AndroidPolicyConfig): String {
        if (!config.enabled) return "Enforcement paused"
        val active = buildList {
            if (config.blockYouTubeShorts) add("YouTube Shorts")
            if (config.blockInstagramReels) add("Instagram Reels")
            if (config.blockInstagramExplore) add("Instagram Explore")
        }
        return if (active.isEmpty()) "None selected" else active.joinToString(" • ")
    }

    fun formatSurfaceBreakdown(
        shortsBlocked: Long,
        reelsBlocked: Long,
        exploreBlocked: Long
    ): String {
        val s = shortsBlocked.coerceAtLeast(0L)
        val r = reelsBlocked.coerceAtLeast(0L)
        val e = exploreBlocked.coerceAtLeast(0L)
        return "Shorts: $s • Reels: $r • Explore: $e"
    }

    fun formatLastBlockedSummary(
        lastBlockedSurface: String,
        lastMatchKind: SurfaceMatchKind
    ): String {
        val surface = lastBlockedSurface.trim()
        if (surface.isEmpty()) return ""
        return if (lastMatchKind != SurfaceMatchKind.NONE) {
            "$surface (via ${lastMatchKind.label})"
        } else {
            surface
        }
    }

    fun formatLastEventAge(lastEventEpochMs: Long, nowEpochMs: Long): String {
        if (lastEventEpochMs <= 0L || nowEpochMs < lastEventEpochMs) return "no events yet"
        val seconds = (nowEpochMs - lastEventEpochMs) / 1000L
        return when {
            seconds < 5L -> "just now"
            seconds < 60L -> "${seconds}s ago"
            seconds < 3600L -> "${seconds / 60L}m ago"
            else -> "${seconds / 3600L}h ago"
        }
    }
}

data class AndroidAppPreset(
    val packageName: String,
    val displayName: String,
    val category: String,
    val defaultDomain: String = ""
)

object AndroidEnforcementPolicy {
    const val YOUTUBE_PACKAGE = "com.google.android.youtube"
    const val INSTAGRAM_PACKAGE = "com.instagram.android"
    const val SYSTEM_UI_PACKAGE = "com.android.systemui"
    const val DEFAULT_ENFORCEMENT_COOLDOWN_MS = 1500L
    const val DEFAULT_SNOOZE_DURATION_MS = 5 * 60 * 1000L

    val COMMON_DISTRACTING_APPS: List<AndroidAppPreset> = listOf(
        AndroidAppPreset("com.zhiliaoapp.musically", "TikTok", "social", "tiktok.com"),
        AndroidAppPreset("com.zhiliaoapp.musically.go", "TikTok Lite", "social", "tiktok.com"),
        AndroidAppPreset("com.instagram.android", "Instagram", "social", "instagram.com"),
        AndroidAppPreset("com.google.android.youtube", "YouTube", "video", "youtube.com"),
        AndroidAppPreset("com.twitter.android", "X / Twitter", "social", "x.com"),
        AndroidAppPreset("com.reddit.frontpage", "Reddit", "forum", "reddit.com"),
        AndroidAppPreset("com.facebook.katana", "Facebook", "social", "facebook.com"),
        AndroidAppPreset("com.snapchat.android", "Snapchat", "social", "snapchat.com"),
        AndroidAppPreset("tv.twitch.android.app", "Twitch", "video", "twitch.tv"),
        AndroidAppPreset("com.netflix.mediaclient", "Netflix", "video", "netflix.com"),
        AndroidAppPreset("com.instagram.barcelona", "Threads", "social", "threads.net"),
        AndroidAppPreset("com.discord", "Discord", "chat", "discord.com")
    )

    val APP_PRESET_CATEGORIES: List<String> = listOf("all", "social", "video", "forum", "chat")

    private val PACKAGE_NAME_REGEX = Regex("^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$")

    fun findAppPreset(packageName: String?): AndroidAppPreset? {
        val clean = packageName?.trim()?.lowercase().orEmpty()
        if (clean.isEmpty()) return null
        return COMMON_DISTRACTING_APPS.firstOrNull { it.packageName.lowercase() == clean }
    }

    fun displayLabelForPackage(packageName: String?): String {
        val clean = packageName?.trim().orEmpty()
        if (clean.isEmpty()) return ""
        return findAppPreset(clean)?.displayName ?: clean
    }

    fun filterAppPresets(query: String, category: String = "all"): List<AndroidAppPreset> {
        val q = query.trim().lowercase()
        val cat = category.trim().lowercase().ifEmpty { "all" }
        return COMMON_DISTRACTING_APPS.filter { preset ->
            val categoryMatch = cat == "all" || preset.category.lowercase() == cat
            val domain = preset.defaultDomain.lowercase()
            val domainMatch = if (q.contains(".")) {
                domain == q || domain.startsWith(q) || domain.endsWith(".$q")
            } else {
                domain.contains(q)
            }
            val queryMatch = q.isEmpty() ||
                preset.displayName.lowercase().contains(q) ||
                preset.packageName.lowercase().contains(q) ||
                domainMatch
            categoryMatch && queryMatch
        }
    }

    fun toggleBlockedPackage(
        current: Set<String>,
        packageName: String,
        effectivelyLocked: Boolean
    ): Result<Set<String>> {
        val clean = packageName.trim().lowercase()
        if (!PACKAGE_NAME_REGEX.matches(clean)) {
            return Result.failure(IllegalArgumentException("Enter a valid package (e.g. com.example.app)."))
        }
        val normalizedCurrent = current.map { it.trim().lowercase() }.toSet()
        return if (clean in normalizedCurrent) {
            if (effectivelyLocked) {
                Result.failure(IllegalStateException("Commitment Lock is active: blocked apps cannot be removed."))
            } else {
                Result.success(normalizedCurrent - clean)
            }
        } else {
            Result.success(normalizedCurrent + clean)
        }
    }

    private val YOUTUBE_SHORTS_VIEW_IDS = listOf(
        "reel_recycler",
        "reel_player_page_container",
        "reel_watch_fragment_root",
        "shorts_player",
        "reel_player_underlay",
        "shorts_lockup_player",
        "reel_progress_bar"
    )

    private val YOUTUBE_SHORTS_DESCRIPTIONS = listOf(
        "like this short",
        "dislike this short",
        "comment on this short",
        "share this short"
    )

    // Intentionally scoped to Reels ("clips_viewer_*"), NOT Stories ("reel_viewer_*") or DMs.
    private val INSTAGRAM_REELS_VIEW_IDS = listOf(
        "clips_viewer_view_pager",
        "clips_video_container",
        "clips_viewer_root",
        "clips_viewer_video_layout"
    )

    private val INSTAGRAM_REELS_DESCRIPTIONS = listOf(
        "like this reel",
        "comment on this reel",
        "share this reel",
        "double tap to like this reel"
    )

    // Intentionally avoids bottom nav tab description "search and explore" to prevent false positives.
    private val INSTAGRAM_EXPLORE_VIEW_IDS = listOf(
        "explore_grid",
        "search_and_explore_grid",
        "discovery_recycler_view",
        "explore_recyclerview",
        "explore_action_bar"
    )

    private val INSTAGRAM_SAFE_DM_VIEW_IDS = listOf(
        "direct_inbox",
        "direct_thread",
        "direct_message",
        "thread_fragment"
    )

    fun shouldTriggerAppBlock(
        foregroundPackage: String?,
        selfPackage: String,
        config: AndroidPolicyConfig,
        snoozedUntilEpochMs: Long = 0L,
        nowEpochMs: Long = 0L
    ): Boolean {
        if (!config.enabled) return false
        val pkg = foregroundPackage?.trim().orEmpty()
        if (pkg.isEmpty() || pkg == selfPackage || pkg == SYSTEM_UI_PACKAGE) return false
        if (snoozedUntilEpochMs > nowEpochMs) return false
        return FocusPolicyEngine.evaluatePackage(pkg, config) == FilterDecision.BLOCK
    }

    fun evaluateAccessibilitySurface(
        signal: AccessibilitySurfaceSignal,
        config: AndroidPolicyConfig
    ): SurfaceBlockReason = evaluateAccessibilitySurfaceDetailed(signal, config).reason

    fun evaluateAccessibilitySurfaceDetailed(
        signal: AccessibilitySurfaceSignal,
        config: AndroidPolicyConfig
    ): SurfaceEvaluationResult {
        if (!config.enabled) return SurfaceEvaluationResult(SurfaceBlockReason.NONE)
        val pkg = signal.packageName.trim().lowercase()
        val ids = signal.viewIds.map { it.lowercase() }
        val descs = signal.contentDescriptions.map { it.lowercase() }

        return when (pkg) {
            YOUTUBE_PACKAGE -> {
                if (!config.blockYouTubeShorts) return SurfaceEvaluationResult(SurfaceBlockReason.NONE)
                val matchedViewId = ids.any { id -> YOUTUBE_SHORTS_VIEW_IDS.any { marker -> id.contains(marker) } }
                if (matchedViewId) {
                    return SurfaceEvaluationResult(SurfaceBlockReason.YOUTUBE_SHORTS, SurfaceMatchKind.VIEW_ID)
                }
                val matchedDesc = descs.any { desc -> YOUTUBE_SHORTS_DESCRIPTIONS.any { marker -> desc.contains(marker) } }
                if (matchedDesc) {
                    SurfaceEvaluationResult(SurfaceBlockReason.YOUTUBE_SHORTS, SurfaceMatchKind.DESCRIPTION)
                } else {
                    SurfaceEvaluationResult(SurfaceBlockReason.NONE)
                }
            }
            INSTAGRAM_PACKAGE -> {
                // Always keep Instagram Direct Messages open and uninterrupted.
                val inDirectMessages = ids.any { id -> INSTAGRAM_SAFE_DM_VIEW_IDS.any { marker -> id.contains(marker) } }
                if (inDirectMessages) return SurfaceEvaluationResult(SurfaceBlockReason.NONE)

                if (config.blockInstagramReels) {
                    val matchedReelId = ids.any { id -> INSTAGRAM_REELS_VIEW_IDS.any { marker -> id.contains(marker) } }
                    if (matchedReelId) {
                        return SurfaceEvaluationResult(SurfaceBlockReason.INSTAGRAM_REELS, SurfaceMatchKind.VIEW_ID)
                    }
                    val matchedReelDesc = descs.any { desc -> INSTAGRAM_REELS_DESCRIPTIONS.any { marker -> desc.contains(marker) } }
                    if (matchedReelDesc) {
                        return SurfaceEvaluationResult(SurfaceBlockReason.INSTAGRAM_REELS, SurfaceMatchKind.DESCRIPTION)
                    }
                }

                if (config.blockInstagramExplore) {
                    val matchedExploreId = ids.any { id -> INSTAGRAM_EXPLORE_VIEW_IDS.any { marker -> id.contains(marker) } }
                    if (matchedExploreId) {
                        return SurfaceEvaluationResult(SurfaceBlockReason.INSTAGRAM_EXPLORE, SurfaceMatchKind.VIEW_ID)
                    }
                }

                SurfaceEvaluationResult(SurfaceBlockReason.NONE)
            }
            else -> SurfaceEvaluationResult(SurfaceBlockReason.NONE)
        }
    }

    fun hasCooldownElapsed(
        lastActionEpochMs: Long,
        nowEpochMs: Long,
        cooldownMs: Long = DEFAULT_ENFORCEMENT_COOLDOWN_MS
    ): Boolean {
        if (lastActionEpochMs <= 0L || nowEpochMs < lastActionEpochMs) return true
        return (nowEpochMs - lastActionEpochMs) >= cooldownMs
    }

    /**
     * Evaluates whether a Flexible Mode app snooze request can be granted against
     * Commitment Lock state and remaining daily recreation allowance (with budget-day rollover).
     * Grants at most `requestedMinutes`, capped by the remaining allowance so users
     * cannot bypass their daily budget via repeated snooze taps.
     */
    fun resolveSnoozeRequest(
        blockedPackage: String,
        commitmentLocked: Boolean,
        allowance: AndroidAllowanceState,
        windows: List<AndroidScheduleWindow> = emptyList(),
        fallbackMode: String = "study",
        requestedMinutes: Int = 5,
        now: java.time.LocalDateTime = java.time.LocalDateTime.now()
    ): SnoozeAllowanceDecision {
        val pkg = blockedPackage.trim()
        val requested = requestedMinutes.coerceIn(1, 60)
        val eval = ScheduleEngine.evaluateSchedule(
            windows = windows,
            fallbackMode = fallbackMode,
            allowance = allowance,
            now = now
        )
        val resetLabel = ScheduleEngine.formatTime(eval.allowance.resetHour, eval.allowance.resetMinute)

        if (commitmentLocked) {
            return SnoozeAllowanceDecision(
                allowed = false,
                grantedMinutes = 0,
                durationMs = 0L,
                remainingBefore = eval.remainingMinutes,
                remainingAfter = eval.remainingMinutes,
                updatedAllowance = eval.allowance,
                reason = "Commitment Lock is active — snooze is disabled."
            )
        }
        if (pkg.isEmpty()) {
            return SnoozeAllowanceDecision(
                allowed = false,
                grantedMinutes = 0,
                durationMs = 0L,
                remainingBefore = eval.remainingMinutes,
                remainingAfter = eval.remainingMinutes,
                updatedAllowance = eval.allowance,
                reason = "No app specified for snooze."
            )
        }
        if (eval.remainingMinutes <= 0) {
            return SnoozeAllowanceDecision(
                allowed = false,
                grantedMinutes = 0,
                durationMs = 0L,
                remainingBefore = 0,
                remainingAfter = 0,
                updatedAllowance = eval.allowance,
                reason = "Daily recreation allowance exhausted — resets at $resetLabel."
            )
        }

        val grant = minOf(requested, eval.remainingMinutes)
        val consumed = ScheduleEngine.consumeAllowance(
            allowance = eval.allowance,
            minutes = grant,
            windows = windows,
            fallbackMode = fallbackMode,
            now = now
        ).getOrElse {
            return SnoozeAllowanceDecision(
                allowed = false,
                grantedMinutes = 0,
                durationMs = 0L,
                remainingBefore = eval.remainingMinutes,
                remainingAfter = eval.remainingMinutes,
                updatedAllowance = eval.allowance,
                reason = it.message ?: "Unable to consume allowance."
            )
        }

        return SnoozeAllowanceDecision(
            allowed = true,
            grantedMinutes = grant,
            durationMs = grant * 60_000L,
            remainingBefore = eval.remainingMinutes,
            remainingAfter = consumed.remainingMinutes,
            updatedAllowance = consumed.allowance,
            reason = if (grant < requested) {
                "Allowing final ${grant}m of today's recreation allowance."
            } else {
                "Allowing ${grant}m (${consumed.remainingMinutes}m left today)."
            }
        )
    }
}

data class SnoozeAllowanceDecision(
    val allowed: Boolean,
    val grantedMinutes: Int,
    val durationMs: Long,
    val remainingBefore: Int,
    val remainingAfter: Int,
    val updatedAllowance: AndroidAllowanceState,
    val reason: String
)

/**
 * Pure Kotlin decision model for resuming local enforcement services after device reboot
 * (`ACTION_BOOT_COMPLETED`) or app update (`ACTION_MY_PACKAGE_REPLACED`).
 */
data class BootRecoveryDecision(
    val startVpn: Boolean,
    val startAppMonitor: Boolean,
    val reason: String
)

object BootRecoveryPlanner {
    const val ACTION_BOOT_COMPLETED = "android.intent.action.BOOT_COMPLETED"
    const val ACTION_MY_PACKAGE_REPLACED = "android.intent.action.MY_PACKAGE_REPLACED"

    fun isSupportedAction(action: String?): Boolean =
        action == ACTION_BOOT_COMPLETED || action == ACTION_MY_PACKAGE_REPLACED

    fun decide(
        action: String?,
        autoResumeOnBoot: Boolean,
        enforcementEnabled: Boolean,
        effectivelyLocked: Boolean,
        vpnPrepared: Boolean,
        hasUsageAccess: Boolean
    ): BootRecoveryDecision {
        if (!isSupportedAction(action)) {
            return BootRecoveryDecision(
                startVpn = false,
                startAppMonitor = false,
                reason = "Ignored unsupported broadcast action"
            )
        }
        if (!effectivelyLocked && !autoResumeOnBoot) {
            return BootRecoveryDecision(
                startVpn = false,
                startAppMonitor = false,
                reason = "Auto-resume on boot is turned off"
            )
        }
        if (!effectivelyLocked && !enforcementEnabled) {
            return BootRecoveryDecision(
                startVpn = false,
                startAppMonitor = false,
                reason = "Enforcement is paused"
            )
        }
        val trigger = if (action == ACTION_MY_PACKAGE_REPLACED) "update" else "reboot"
        val startVpn = vpnPrepared
        val startAppMonitor = hasUsageAccess
        val lockSuffix = if (effectivelyLocked) " (Commitment Lock enforced)" else ""
        val reason = when {
            startVpn && startAppMonitor -> "Resumed DNS Shield & App Monitor after $trigger$lockSuffix"
            startVpn -> "Resumed DNS Shield after $trigger (Usage Access missing)$lockSuffix"
            startAppMonitor -> "Resumed App Monitor after $trigger (VPN consent missing)$lockSuffix"
            else -> "No eligible service to resume after $trigger (grant VPN or Usage Access)$lockSuffix"
        }
        return BootRecoveryDecision(
            startVpn = startVpn,
            startAppMonitor = startAppMonitor,
            reason = reason
        )
    }
}
