package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Test

class FocusPolicyEngineTest {
    @Test
    fun blocksConfiguredDomainsAndSubdomains() {
        val cfg = AndroidPolicyConfig(blockedDomains = setOf("tiktok.com", "twitch.tv"))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateDomain("www.tiktok.com", cfg))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateDomain("www.tiktok.com.", cfg))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateDomain("m.twitch.tv", cfg))
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluateDomain("github.com", cfg))
    }

    @Test
    fun blocksConfiguredPackagesWhenEnabled() {
        val cfg = AndroidPolicyConfig(enabled = true, blockedPackages = setOf("com.zhiliaoapp.musically"))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluatePackage("com.zhiliaoapp.musically", cfg))
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluatePackage("org.mozilla.firefox", cfg))

        val disabled = cfg.copy(enabled = false)
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluatePackage("com.zhiliaoapp.musically", disabled))
    }

    @Test
    fun evaluatesShortsReelsAndExploreUrls() {
        val cfg = AndroidPolicyConfig(
            enabled = true,
            blockYouTubeShorts = true,
            blockInstagramReels = true,
            blockInstagramExplore = true
        )
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateUrl("https://www.youtube.com/shorts/abc123", cfg))
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluateUrl("https://www.youtube.com/watch?v=rust101", cfg))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateUrl("https://www.instagram.com/reels/xyz/", cfg))
        assertEquals(FilterDecision.BLOCK, FocusPolicyEngine.evaluateUrl("https://www.instagram.com/explore/", cfg))
        assertEquals(FilterDecision.ALLOW, FocusPolicyEngine.evaluateUrl("https://www.instagram.com/direct/inbox/", cfg))
    }
}
