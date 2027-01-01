package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidEnforcementPolicyTest {
    private val defaultConfig = AndroidPolicyConfig(
        enabled = true,
        blockYouTubeShorts = true,
        blockInstagramReels = true,
        blockInstagramExplore = true,
        blockedPackages = setOf("com.zhiliaoapp.musically", "tv.twitch.android.app")
    )

    @Test
    fun triggersBlockOnlyForConfiguredNonSelfPackages() {
        val selfPkg = "dev.aperto"
        assertTrue(AndroidEnforcementPolicy.shouldTriggerAppBlock("com.zhiliaoapp.musically", selfPkg, defaultConfig))
        assertTrue(AndroidEnforcementPolicy.shouldTriggerAppBlock("tv.twitch.android.app", selfPkg, defaultConfig))

        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock(selfPkg, selfPkg, defaultConfig))
        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock("com.android.systemui", selfPkg, defaultConfig))
        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock("org.mozilla.firefox", selfPkg, defaultConfig))
        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock("", selfPkg, defaultConfig))
        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock(null, selfPkg, defaultConfig))

        val disabled = defaultConfig.copy(enabled = false)
        assertFalse(AndroidEnforcementPolicy.shouldTriggerAppBlock("com.zhiliaoapp.musically", selfPkg, disabled))
    }

    @Test
    fun respectsActiveSnoozeWindowAndExpiresCleanly() {
        val now = 1_000_000L
        assertFalse(
            AndroidEnforcementPolicy.shouldTriggerAppBlock(
                foregroundPackage = "com.zhiliaoapp.musically",
                selfPackage = "dev.aperto",
                config = defaultConfig,
                snoozedUntilEpochMs = now + 60_000L,
                nowEpochMs = now
            )
        )
        assertTrue(
            AndroidEnforcementPolicy.shouldTriggerAppBlock(
                foregroundPackage = "com.zhiliaoapp.musically",
                selfPackage = "dev.aperto",
                config = defaultConfig,
                snoozedUntilEpochMs = now - 1L,
                nowEpochMs = now
            )
        )
    }

    @Test
    fun detectsActiveYouTubeShortsWithoutFalsePositiveOnNormalVideos() {
        val activeShortsById = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            viewIds = setOf("com.google.android.youtube:id/reel_player_page_container")
        )
        assertEquals(
            SurfaceBlockReason.YOUTUBE_SHORTS,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(activeShortsById, defaultConfig)
        )

        val activeShortsByDesc = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            contentDescriptions = setOf("Dislike this short")
        )
        assertEquals(
            SurfaceBlockReason.YOUTUBE_SHORTS,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(activeShortsByDesc, defaultConfig)
        )

        // Normal watch page with bottom nav bar "Shorts" tab label must NOT trigger blocking.
        val normalVideo = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            viewIds = setOf("com.google.android.youtube:id/watch_player"),
            contentDescriptions = setOf("Shorts", "Home", "Subscriptions")
        )
        assertEquals(
            SurfaceBlockReason.NONE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(normalVideo, defaultConfig)
        )

        val shortsDisabled = defaultConfig.copy(blockYouTubeShorts = false)
        assertEquals(
            SurfaceBlockReason.NONE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(activeShortsById, shortsDisabled)
        )
    }

    @Test
    fun detectsInstagramReelsAndExploreWhileKeepingStoriesAndDmsOpen() {
        val reelsSignal = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            viewIds = setOf("com.instagram.android:id/clips_viewer_view_pager")
        )
        assertEquals(
            SurfaceBlockReason.INSTAGRAM_REELS,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(reelsSignal, defaultConfig)
        )

        val exploreSignal = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            viewIds = setOf("com.instagram.android:id/explore_grid")
        )
        assertEquals(
            SurfaceBlockReason.INSTAGRAM_EXPLORE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(exploreSignal, defaultConfig)
        )

        // Direct Messages must always remain open even if another marker appears.
        val dmSignal = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            viewIds = setOf(
                "com.instagram.android:id/direct_thread_container",
                "com.instagram.android:id/explore_grid"
            )
        )
        assertEquals(
            SurfaceBlockReason.NONE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(dmSignal, defaultConfig)
        )

        // Stories ("reel_viewer_root") and bottom nav "Search and explore" must NOT be blocked as Reels/Explore.
        val storiesSignal = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            viewIds = setOf("com.instagram.android:id/reel_viewer_root"),
            contentDescriptions = setOf("Search and explore")
        )
        assertEquals(
            SurfaceBlockReason.NONE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(storiesSignal, defaultConfig)
        )
    }

    @Test
    fun ignoresUnknownPackagesAndHandlesCooldownAndClockRollback() {
        val bankingSignal = AccessibilitySurfaceSignal(
            packageName = "com.example.bank",
            viewIds = setOf("com.example.bank:id/reel_player_page_container")
        )
        assertEquals(
            SurfaceBlockReason.NONE,
            AndroidEnforcementPolicy.evaluateAccessibilitySurface(bankingSignal, defaultConfig)
        )

        assertTrue(AndroidEnforcementPolicy.hasCooldownElapsed(0L, 1000L))
        assertFalse(AndroidEnforcementPolicy.hasCooldownElapsed(1000L, 2000L, cooldownMs = 1500L))
        assertTrue(AndroidEnforcementPolicy.hasCooldownElapsed(1000L, 2500L, cooldownMs = 1500L))
        // Clock jumped backward -> do not permanently suppress enforcement.
        assertTrue(AndroidEnforcementPolicy.hasCooldownElapsed(5000L, 2000L, cooldownMs = 1500L))
    }

    @Test
    fun appPresetCatalogProvidesUniqueValidPackagesAndDisplayLabels() {
        val packages = AndroidEnforcementPolicy.COMMON_DISTRACTING_APPS.map { it.packageName }
        assertTrue(packages.size >= 10)
        assertEquals(packages.size, packages.toSet().size)
        assertTrue(packages.all { it.contains(".") && it == it.lowercase() })

        assertEquals("TikTok", AndroidEnforcementPolicy.displayLabelForPackage("com.zhiliaoapp.musically"))
        assertEquals("TikTok", AndroidEnforcementPolicy.displayLabelForPackage(" COM.ZHILIAOAPP.MUSICALLY "))
        assertEquals("com.example.custom", AndroidEnforcementPolicy.displayLabelForPackage("com.example.custom"))
        assertEquals("", AndroidEnforcementPolicy.displayLabelForPackage("   "))
        assertEquals("reddit.com", AndroidEnforcementPolicy.findAppPreset("com.reddit.frontpage")?.defaultDomain)
    }

    @Test
    fun filterAppPresetsMatchesByNamePackageDomainAndCategory() {
        val all = AndroidEnforcementPolicy.filterAppPresets("")
        assertEquals(AndroidEnforcementPolicy.COMMON_DISTRACTING_APPS.size, all.size)

        val videoApps = AndroidEnforcementPolicy.filterAppPresets("", "video")
        assertTrue(videoApps.any { it.displayName == "YouTube" })
        assertTrue(videoApps.any { it.displayName == "Twitch" })
        assertTrue(videoApps.all { it.category == "video" })

        val byDomain = AndroidEnforcementPolicy.filterAppPresets("x.com")
        assertEquals(listOf("com.twitter.android"), byDomain.map { it.packageName })

        val byPackage = AndroidEnforcementPolicy.filterAppPresets("frontpage", "forum")
        assertEquals(listOf("Reddit"), byPackage.map { it.displayName })

        assertTrue(AndroidEnforcementPolicy.filterAppPresets("nonexistent-app-xyz").isEmpty())
    }

    @Test
    fun toggleBlockedPackageEnforcesValidationAndCommitmentLock() {
        val initial = setOf("com.zhiliaoapp.musically")

        // Tightening (adding) is allowed even when locked.
        val added = AndroidEnforcementPolicy.toggleBlockedPackage(
            current = initial,
            packageName = " COM.REDDIT.FRONTPAGE ",
            effectivelyLocked = true
        )
        assertTrue(added.isSuccess)
        assertEquals(setOf("com.zhiliaoapp.musically", "com.reddit.frontpage"), added.getOrThrow())

        // Weakening (removing) is rejected when effectively locked.
        val blockedRemoval = AndroidEnforcementPolicy.toggleBlockedPackage(
            current = initial,
            packageName = "com.zhiliaoapp.musically",
            effectivelyLocked = true
        )
        assertTrue(blockedRemoval.isFailure)

        // Removing is permitted when unlocked (flexible mode or temporary release).
        val unlockedRemoval = AndroidEnforcementPolicy.toggleBlockedPackage(
            current = initial,
            packageName = "com.zhiliaoapp.musically",
            effectivelyLocked = false
        )
        assertTrue(unlockedRemoval.isSuccess)
        assertTrue(unlockedRemoval.getOrThrow().isEmpty())

        // Invalid package names are rejected.
        assertTrue(AndroidEnforcementPolicy.toggleBlockedPackage(initial, "not a package", false).isFailure)
        assertTrue(AndroidEnforcementPolicy.toggleBlockedPackage(initial, "singleword", false).isFailure)
    }

    @Test
    fun evaluateAccessibilitySurfaceDetailedReportsMatchKind() {
        val shortsById = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            viewIds = setOf("com.google.android.youtube:id/reel_player_page_container")
        )
        assertEquals(
            SurfaceEvaluationResult(SurfaceBlockReason.YOUTUBE_SHORTS, SurfaceMatchKind.VIEW_ID),
            AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(shortsById, defaultConfig)
        )

        val shortsByDesc = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            contentDescriptions = setOf("Like this short")
        )
        assertEquals(
            SurfaceEvaluationResult(SurfaceBlockReason.YOUTUBE_SHORTS, SurfaceMatchKind.DESCRIPTION),
            AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(shortsByDesc, defaultConfig)
        )

        val reelsByDesc = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            contentDescriptions = setOf("Share this reel")
        )
        assertEquals(
            SurfaceEvaluationResult(SurfaceBlockReason.INSTAGRAM_REELS, SurfaceMatchKind.DESCRIPTION),
            AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(reelsByDesc, defaultConfig)
        )

        val exploreById = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.INSTAGRAM_PACKAGE,
            viewIds = setOf("com.instagram.android:id/explore_grid")
        )
        assertEquals(
            SurfaceEvaluationResult(SurfaceBlockReason.INSTAGRAM_EXPLORE, SurfaceMatchKind.VIEW_ID),
            AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(exploreById, defaultConfig)
        )

        val normalWatch = AccessibilitySurfaceSignal(
            packageName = AndroidEnforcementPolicy.YOUTUBE_PACKAGE,
            viewIds = setOf("com.google.android.youtube:id/watch_player")
        )
        assertEquals(
            SurfaceEvaluationResult(SurfaceBlockReason.NONE, SurfaceMatchKind.NONE),
            AndroidEnforcementPolicy.evaluateAccessibilitySurfaceDetailed(normalWatch, defaultConfig)
        )
    }

    @Test
    fun accessibilityDiagnosticsParsesSettingsAndFormatsSummaries() {
        val pkg = "dev.aperto"
        val cls = "dev.aperto.ApertoAccessibilityService"

        assertTrue(
            AccessibilityDiagnostics.isEnabledInSettingsList(
                "com.other/com.other.Svc:$pkg/$cls",
                pkg,
                cls
            )
        )
        assertTrue(
            AccessibilityDiagnostics.isEnabledInSettingsList(
                "DEV.APERTO/.ApertoAccessibilityService",
                pkg,
                cls
            )
        )
        assertFalse(
            AccessibilityDiagnostics.isEnabledInSettingsList(
                "com.other/com.other.ApertoAccessibilityService",
                pkg,
                cls
            )
        )
        assertFalse(AccessibilityDiagnostics.isEnabledInSettingsList(null, pkg, cls))
        assertFalse(AccessibilityDiagnostics.isEnabledInSettingsList("", pkg, cls))

        assertEquals("Connected", AccessibilityDiagnostics.formatStatusLabel(true, true))
        assertEquals("Enabled (awaiting reconnect)", AccessibilityDiagnostics.formatStatusLabel(false, true))
        assertEquals("Not enabled", AccessibilityDiagnostics.formatStatusLabel(false, false))

        assertEquals(
            "YouTube Shorts • Instagram Reels • Instagram Explore",
            AccessibilityDiagnostics.formatActiveProtections(defaultConfig)
        )
        assertEquals(
            "Enforcement paused",
            AccessibilityDiagnostics.formatActiveProtections(defaultConfig.copy(enabled = false))
        )
        assertEquals(
            "None selected",
            AccessibilityDiagnostics.formatActiveProtections(
                defaultConfig.copy(
                    blockYouTubeShorts = false,
                    blockInstagramReels = false,
                    blockInstagramExplore = false
                )
            )
        )
        assertEquals(
            "Shorts: 3 • Reels: 2 • Explore: 0",
            AccessibilityDiagnostics.formatSurfaceBreakdown(3L, 2L, -1L)
        )
        assertEquals(
            "YouTube Shorts (via view ID)",
            AccessibilityDiagnostics.formatLastBlockedSummary("YouTube Shorts", SurfaceMatchKind.VIEW_ID)
        )
        assertEquals("", AccessibilityDiagnostics.formatLastBlockedSummary("  ", SurfaceMatchKind.VIEW_ID))
        assertEquals("no events yet", AccessibilityDiagnostics.formatLastEventAge(0L, 10_000L))
        assertEquals("just now", AccessibilityDiagnostics.formatLastEventAge(8_000L, 10_000L))
        assertEquals("45s ago", AccessibilityDiagnostics.formatLastEventAge(15_000L, 60_000L))
        assertEquals("5m ago", AccessibilityDiagnostics.formatLastEventAge(0L + 1_000L, 301_000L))
    }

    @Test
    fun bootRecoveryPlannerHonorsPermissionsAndCommitmentLock() {
        assertTrue(BootRecoveryPlanner.isSupportedAction(BootRecoveryPlanner.ACTION_BOOT_COMPLETED))
        assertTrue(BootRecoveryPlanner.isSupportedAction(BootRecoveryPlanner.ACTION_MY_PACKAGE_REPLACED))
        assertFalse(BootRecoveryPlanner.isSupportedAction("android.intent.action.AIRPLANE_MODE"))
        assertFalse(BootRecoveryPlanner.isSupportedAction(null))

        val ignored = BootRecoveryPlanner.decide(
            action = "android.intent.action.TIME_SET",
            autoResumeOnBoot = true,
            enforcementEnabled = true,
            effectivelyLocked = true,
            vpnPrepared = true,
            hasUsageAccess = true
        )
        assertFalse(ignored.startVpn)
        assertFalse(ignored.startAppMonitor)

        val disabled = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_BOOT_COMPLETED,
            autoResumeOnBoot = false,
            enforcementEnabled = true,
            effectivelyLocked = false,
            vpnPrepared = true,
            hasUsageAccess = true
        )
        assertFalse(disabled.startVpn)
        assertFalse(disabled.startAppMonitor)
        assertTrue(disabled.reason.contains("turned off"))

        val paused = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_BOOT_COMPLETED,
            autoResumeOnBoot = true,
            enforcementEnabled = false,
            effectivelyLocked = false,
            vpnPrepared = true,
            hasUsageAccess = true
        )
        assertFalse(paused.startVpn)
        assertFalse(paused.startAppMonitor)
        assertTrue(paused.reason.contains("paused"))

        val lockedOverride = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_MY_PACKAGE_REPLACED,
            autoResumeOnBoot = false,
            enforcementEnabled = false,
            effectivelyLocked = true,
            vpnPrepared = true,
            hasUsageAccess = true
        )
        assertTrue(lockedOverride.startVpn)
        assertTrue(lockedOverride.startAppMonitor)
        assertTrue(lockedOverride.reason.contains("update"))
        assertTrue(lockedOverride.reason.contains("Commitment Lock"))

        val vpnOnly = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_BOOT_COMPLETED,
            autoResumeOnBoot = true,
            enforcementEnabled = true,
            effectivelyLocked = false,
            vpnPrepared = true,
            hasUsageAccess = false
        )
        assertTrue(vpnOnly.startVpn)
        assertFalse(vpnOnly.startAppMonitor)
        assertTrue(vpnOnly.reason.contains("Usage Access missing"))

        val monitorOnly = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_BOOT_COMPLETED,
            autoResumeOnBoot = true,
            enforcementEnabled = true,
            effectivelyLocked = false,
            vpnPrepared = false,
            hasUsageAccess = true
        )
        assertFalse(monitorOnly.startVpn)
        assertTrue(monitorOnly.startAppMonitor)
        assertTrue(monitorOnly.reason.contains("VPN consent missing"))

        val noneEligible = BootRecoveryPlanner.decide(
            action = BootRecoveryPlanner.ACTION_BOOT_COMPLETED,
            autoResumeOnBoot = true,
            enforcementEnabled = true,
            effectivelyLocked = false,
            vpnPrepared = false,
            hasUsageAccess = false
        )
        assertFalse(noneEligible.startVpn)
        assertFalse(noneEligible.startAppMonitor)
        assertTrue(noneEligible.reason.contains("No eligible service"))
    }

    @Test
    fun resolveSnoozeRequestEnforcesLockAllowanceCapAndRollover() {
        val now = java.time.LocalDateTime.of(2027, 1, 2, 12, 0)
        val baseAllowance = AndroidAllowanceState(
            dailyLimitMinutes = 30,
            usedMinutes = 10,
            resetHour = 4,
            resetMinute = 0,
            lastResetDate = "2027-01-02"
        )

        // Commitment Lock always denies snooze even when allowance remains.
        val locked = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "com.zhiliaoapp.musically",
            commitmentLocked = true,
            allowance = baseAllowance,
            requestedMinutes = 5,
            now = now
        )
        assertFalse(locked.allowed)
        assertEquals(0, locked.grantedMinutes)
        assertEquals(20, locked.remainingAfter)
        assertTrue(locked.reason.contains("Commitment Lock"))

        // Blank package is rejected.
        val blankPkg = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "  ",
            commitmentLocked = false,
            allowance = baseAllowance,
            requestedMinutes = 5,
            now = now
        )
        assertFalse(blankPkg.allowed)
        assertEquals(0, blankPkg.grantedMinutes)

        // Full 5m snooze deducts 5m from daily allowance.
        val fullGrant = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "com.zhiliaoapp.musically",
            commitmentLocked = false,
            allowance = baseAllowance,
            requestedMinutes = 5,
            now = now
        )
        assertTrue(fullGrant.allowed)
        assertEquals(5, fullGrant.grantedMinutes)
        assertEquals(5 * 60_000L, fullGrant.durationMs)
        assertEquals(20, fullGrant.remainingBefore)
        assertEquals(15, fullGrant.remainingAfter)
        assertEquals(15, fullGrant.updatedAllowance.usedMinutes)

        // Remaining < requested caps the snooze at the remaining minutes (3m).
        val partialAllowance = baseAllowance.copy(usedMinutes = 27)
        val partialGrant = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "com.zhiliaoapp.musically",
            commitmentLocked = false,
            allowance = partialAllowance,
            requestedMinutes = 5,
            now = now
        )
        assertTrue(partialGrant.allowed)
        assertEquals(3, partialGrant.grantedMinutes)
        assertEquals(3 * 60_000L, partialGrant.durationMs)
        assertEquals(0, partialGrant.remainingAfter)
        assertTrue(partialGrant.reason.contains("final 3m"))

        // Exhausted allowance denies snooze with reset boundary.
        val exhaustedAllowance = baseAllowance.copy(usedMinutes = 30)
        val exhausted = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "com.zhiliaoapp.musically",
            commitmentLocked = false,
            allowance = exhaustedAllowance,
            requestedMinutes = 5,
            now = now
        )
        assertFalse(exhausted.allowed)
        assertEquals(0, exhausted.grantedMinutes)
        assertTrue(exhausted.reason.contains("exhausted"))
        assertTrue(exhausted.reason.contains("04:00"))

        // Next budget day rolls over usedMinutes and allows snooze again.
        val nextDay = java.time.LocalDateTime.of(2027, 1, 3, 5, 0)
        val rolledGrant = AndroidEnforcementPolicy.resolveSnoozeRequest(
            blockedPackage = "com.zhiliaoapp.musically",
            commitmentLocked = false,
            allowance = exhaustedAllowance,
            requestedMinutes = 5,
            now = nextDay
        )
        assertTrue(rolledGrant.allowed)
        assertEquals(5, rolledGrant.grantedMinutes)
        assertEquals(30, rolledGrant.remainingBefore)
        assertEquals(25, rolledGrant.remainingAfter)
        assertEquals("2027-01-03", rolledGrant.updatedAllowance.lastResetDate)
    }
}
