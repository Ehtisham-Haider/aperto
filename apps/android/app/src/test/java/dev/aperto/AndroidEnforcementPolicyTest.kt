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
}
