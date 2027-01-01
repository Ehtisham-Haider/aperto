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

    @Test
    fun findMatchingDomainRuleReturnsNormalizedRule() {
        val cfg = AndroidPolicyConfig(blockedDomains = setOf("WWW.TikTok.COM.", "twitch.tv"))
        assertEquals("tiktok.com", FocusPolicyEngine.findMatchingDomainRule("m.tiktok.com.", cfg))
        assertEquals("twitch.tv", FocusPolicyEngine.findMatchingDomainRule("twitch.tv", cfg))
        assertEquals(null, FocusPolicyEngine.findMatchingDomainRule("not-tiktok.com", cfg))
    }

    @Test
    fun testInputExplainsDomainAndUrlDecisions() {
        val cfg = AndroidPolicyConfig(
            enabled = true,
            blockYouTubeShorts = true,
            blockInstagramReels = true,
            blockInstagramExplore = true,
            blockedDomains = setOf("tiktok.com", "reddit.com")
        )

        val shorts = FocusPolicyEngine.testInput("https://www.youtube.com/shorts/abc123", cfg)
        assertEquals(FilterDecision.BLOCK, shorts.decision)
        assertEquals("url", shorts.kind)

        val ytWatch = FocusPolicyEngine.testInput("youtube.com/watch?v=rust101", cfg)
        assertEquals(FilterDecision.ALLOW, ytWatch.decision)
        assertEquals("url", ytWatch.kind)

        val reels = FocusPolicyEngine.testInput("https://instagram.com/reels/xyz", cfg)
        assertEquals(FilterDecision.BLOCK, reels.decision)

        val igDm = FocusPolicyEngine.testInput("https://www.instagram.com/direct/inbox/", cfg)
        assertEquals(FilterDecision.ALLOW, igDm.decision)

        val blockedDomain = FocusPolicyEngine.testInput("*.REDDIT.COM.", cfg)
        assertEquals(FilterDecision.BLOCK, blockedDomain.decision)
        assertEquals("reddit.com", blockedDomain.normalizedTarget)

        val allowedDomain = FocusPolicyEngine.testInput("github.com", cfg)
        assertEquals(FilterDecision.ALLOW, allowedDomain.decision)
        assertEquals("domain", allowedDomain.kind)

        val invalid = FocusPolicyEngine.testInput("localhost", cfg)
        assertEquals("invalid", invalid.kind)

        val empty = FocusPolicyEngine.testInput("   ", cfg)
        assertEquals("empty", empty.kind)

        val disabled = FocusPolicyEngine.testInput("tiktok.com", cfg.copy(enabled = false))
        assertEquals(FilterDecision.ALLOW, disabled.decision)
    }
}
