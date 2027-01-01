package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PolicyBackupEngineTest {
    @Test
    fun normalizeDomainRuleHandlesUrlsWildcardsAndRejectsInvalid() {
        assertEquals("reddit.com", PolicyBackupEngine.normalizeDomainRule("https://www.reddit.com/r/all?sort=top#top"))
        assertEquals("x.com", PolicyBackupEngine.normalizeDomainRule("*.X.COM."))
        assertEquals("tiktok.com", PolicyBackupEngine.normalizeDomainRule("http://tiktok.com:8443/feed"))
        assertEquals("news.ycombinator.com", PolicyBackupEngine.normalizeDomainRule("news.ycombinator.com"))

        assertNull(PolicyBackupEngine.normalizeDomainRule(""))
        assertNull(PolicyBackupEngine.normalizeDomainRule("localhost"))
        assertNull(PolicyBackupEngine.normalizeDomainRule("not a domain.com"))
        assertNull(PolicyBackupEngine.normalizeDomainRule("-bad.com"))
        assertNull(PolicyBackupEngine.normalizeDomainRule("bad..com"))
    }

    @Test
    fun mergeBlockedDomainsNormalizesAndDeduplicates() {
        val merged = PolicyBackupEngine.mergeBlockedDomains(
            existing = setOf("https://www.tiktok.com/"),
            incoming = listOf("*.tiktok.com", "reddit.com", "invalid")
        )
        assertEquals(setOf("tiktok.com", "reddit.com"), merged)
    }

    @Test
    fun exportAndImportRoundTripPreservesFullSnapshot() {
        val original = AndroidPolicySnapshot(
            enforcementEnabled = true,
            blockYouTubeShorts = true,
            blockInstagramReels = true,
            blockInstagramExplore = false,
            blockedDomains = setOf("tiktok.com", "reddit.com"),
            blockedPackages = setOf("com.zhiliaoapp.musically"),
            scheduleMode = "work",
            dailyAllowanceMinutes = 90,
            usedAllowanceMinutes = 25,
            resetHour = 5,
            resetMinute = 30,
            scheduleWindows = listOf(
                AndroidScheduleWindow(
                    id = "win-1",
                    name = "Morning \"Deep\" Work",
                    mode = "work",
                    daysOfWeek = setOf(1, 2, 3, 4, 5),
                    startHour = 8,
                    startMinute = 30,
                    endHour = 12,
                    endMinute = 0,
                    allDay = false,
                    enabled = true
                )
            ),
            goals = listOf(
                AndroidGoal(
                    id = "g-1",
                    title = "Ship v1\nCleanly",
                    completed = false,
                    category = "work",
                    milestones = listOf(
                        AndroidMilestone(id = "m-1", title = "Tests green", completed = true)
                    )
                )
            ),
            tasks = listOf(
                AndroidTask(id = "t-1", title = "Daily focus review", cadence = "daily", goalId = "g-1", completed = true)
            ),
            localOnlyPrivacy = true
        )

        val json = PolicyBackupEngine.exportPolicyJson(original)
        val result = PolicyBackupEngine.importPolicyJson(
            rawJson = json,
            current = AndroidPolicySnapshot(),
            isEffectivelyLocked = false
        ).getOrThrow()

        assertEquals(PolicyBackupEngine.SCHEMA_VERSION, result.sourceSchema)
        assertEquals(original, result.snapshot)
        assertEquals(2, result.importedDomains)
        assertEquals(1, result.importedGoals)
        assertEquals(1, result.importedTasks)
    }

    @Test
    fun importsDaemonFormatJsonSchema() {
        val daemonJson = """
            {
              "enabled": true,
              "youtube": { "blockShorts": true },
              "instagram": { "blockReels": true, "blockExplore": true },
              "websites": { "blockedDomains": ["https://www.reddit.com", "*.twitter.com"] },
              "appRules": [
                { "decision": "block", "identifiers": ["com.instagram.android", "slack.exe"] },
                { "decision": "allow", "identifiers": ["org.mozilla.firefox"] }
              ],
              "schedule": {
                "mode": "study",
                "resetHour": 6,
                "resetMinute": 15,
                "allowance": { "dailyLimitMinutes": 60, "usedMinutes": 10 },
                "windows": [
                  { "id": "w1", "name": "Evening Study", "mode": "study", "daysOfWeek": [1,3,5], "startTime": "18:30", "endTime": "21:00", "allDay": false, "enabled": true }
                ]
              }
            }
        """.trimIndent()

        val result = PolicyBackupEngine.importPolicyJson(
            rawJson = daemonJson,
            current = AndroidPolicySnapshot(),
            isEffectivelyLocked = false
        ).getOrThrow()

        assertEquals("aperto-daemon/v1", result.sourceSchema)
        assertEquals(setOf("reddit.com", "twitter.com"), result.snapshot.blockedDomains)
        assertEquals(setOf("com.instagram.android"), result.snapshot.blockedPackages)
        assertEquals(60, result.snapshot.dailyAllowanceMinutes)
        assertEquals(10, result.snapshot.usedAllowanceMinutes)
        assertEquals(6, result.snapshot.resetHour)
        assertEquals(15, result.snapshot.resetMinute)
        assertEquals(1, result.snapshot.scheduleWindows.size)
        assertEquals(18, result.snapshot.scheduleWindows[0].startHour)
        assertEquals(30, result.snapshot.scheduleWindows[0].startMinute)
    }

    @Test
    fun rejectsWeakeningImportWhenCommitmentLockIsActive() {
        val current = AndroidPolicySnapshot(
            enforcementEnabled = true,
            blockYouTubeShorts = true,
            blockInstagramReels = true,
            blockInstagramExplore = true,
            blockedDomains = setOf("tiktok.com", "twitch.tv"),
            blockedPackages = setOf("com.zhiliaoapp.musically"),
            scheduleMode = "study",
            dailyAllowanceMinutes = 60,
            usedAllowanceMinutes = 20,
            scheduleWindows = listOf(
                AndroidScheduleWindow(id = "win-lock", name = "Study Block", mode = "study", enabled = true)
            )
        )

        // Removing a blocked domain must fail
        val removedDomain = PolicyBackupEngine.exportPolicyJson(current.copy(blockedDomains = setOf("tiktok.com")))
        assertTrue(PolicyBackupEngine.importPolicyJson(removedDomain, current, isEffectivelyLocked = true).isFailure)

        // Increasing daily allowance must fail
        val higherLimit = PolicyBackupEngine.exportPolicyJson(current.copy(dailyAllowanceMinutes = 120))
        assertTrue(PolicyBackupEngine.importPolicyJson(higherLimit, current, isEffectivelyLocked = true).isFailure)

        // Disabling Shorts filter must fail
        val disabledShorts = PolicyBackupEngine.exportPolicyJson(current.copy(blockYouTubeShorts = false))
        assertTrue(PolicyBackupEngine.importPolicyJson(disabledShorts, current, isEffectivelyLocked = true).isFailure)

        // Downgrading locked focus window to recreation must fail
        val downgradedWindow = PolicyBackupEngine.exportPolicyJson(
            current.copy(scheduleWindows = listOf(AndroidScheduleWindow(id = "win-lock", name = "Study Block", mode = "recreation", enabled = true)))
        )
        assertTrue(PolicyBackupEngine.importPolicyJson(downgradedWindow, current, isEffectivelyLocked = true).isFailure)

        // Tightening (adding domain + lowering daily limit) must succeed while locked
        val tightened = PolicyBackupEngine.exportPolicyJson(
            current.copy(
                blockedDomains = setOf("tiktok.com", "twitch.tv", "reddit.com"),
                dailyAllowanceMinutes = 45
            )
        )
        val ok = PolicyBackupEngine.importPolicyJson(tightened, current, isEffectivelyLocked = true)
        assertTrue(ok.isSuccess)
        assertEquals(45, ok.getOrThrow().snapshot.dailyAllowanceMinutes)
        assertTrue("reddit.com" in ok.getOrThrow().snapshot.blockedDomains)
    }

    @Test
    fun rejectsMalformedJsonAndTrailingGarbage() {
        val current = AndroidPolicySnapshot()
        assertTrue(PolicyBackupEngine.importPolicyJson("{invalid", current, false).isFailure)
        assertTrue(PolicyBackupEngine.importPolicyJson("[]", current, false).isFailure)
        assertTrue(PolicyBackupEngine.importPolicyJson("{} extra", current, false).isFailure)
        assertFalse(PolicyBackupEngine.parseJson("{\"a\": \"\\u0041\"}").isFailure)
        assertEquals("A", (PolicyBackupEngine.parseJson("{\"a\": \"\\u0041\"}").getOrThrow() as Map<*, *>)["a"])
    }

    @Test
    fun domainPresetCatalogProvidesUniqueValidDomainsAndLabels() {
        val domains = PolicyBackupEngine.COMMON_DISTRACTING_DOMAINS.map { it.domain }
        assertTrue(domains.size >= 10)
        assertEquals(domains.size, domains.toSet().size)
        assertTrue(domains.all { PolicyBackupEngine.normalizeDomainRule(it) == it })

        assertEquals("Reddit", PolicyBackupEngine.findDomainPreset("https://www.reddit.com/r/all")?.displayName)
        assertEquals("TikTok", PolicyBackupEngine.displayLabelForDomain("*.TIKTOK.COM."))
        assertEquals("example.org", PolicyBackupEngine.displayLabelForDomain("example.org"))
        assertEquals("", PolicyBackupEngine.displayLabelForDomain("   "))
    }

    @Test
    fun filterDomainPresetsSupportsCategoryAndDotBoundaryMatching() {
        val all = PolicyBackupEngine.filterDomainPresets("")
        assertEquals(PolicyBackupEngine.COMMON_DISTRACTING_DOMAINS.size, all.size)

        val video = PolicyBackupEngine.filterDomainPresets("", "video")
        assertTrue(video.any { it.domain == "youtube.com" })
        assertTrue(video.any { it.domain == "netflix.com" })
        assertTrue(video.all { it.category == "video" })

        // Dot-boundary matching prevents "x.com" from matching "netflix.com"
        val xOnly = PolicyBackupEngine.filterDomainPresets("x.com")
        assertEquals(listOf("x.com"), xOnly.map { it.domain })

        val hackerNews = PolicyBackupEngine.filterDomainPresets("hacker", "forum")
        assertEquals(listOf("news.ycombinator.com"), hackerNews.map { it.domain })

        assertTrue(PolicyBackupEngine.filterDomainPresets("nonexistent-domain-xyz").isEmpty())
    }

    @Test
    fun toggleBlockedDomainEnforcesValidationNormalizationAndCommitmentLock() {
        val initial = setOf("https://www.tiktok.com/")

        // Tightening (adding) succeeds even when locked
        val added = PolicyBackupEngine.toggleBlockedDomain(initial, "*.Reddit.COM/r/all", effectivelyLocked = true)
        assertTrue(added.isSuccess)
        assertEquals(setOf("tiktok.com", "reddit.com"), added.getOrThrow())

        // Weakening (removing) is rejected when locked
        assertTrue(PolicyBackupEngine.toggleBlockedDomain(initial, "tiktok.com", effectivelyLocked = true).isFailure)

        // Removing succeeds when unlocked
        val removed = PolicyBackupEngine.toggleBlockedDomain(initial, "www.tiktok.com", effectivelyLocked = false)
        assertTrue(removed.isSuccess)
        assertTrue(removed.getOrThrow().isEmpty())

        // Invalid domain rejected
        assertTrue(PolicyBackupEngine.toggleBlockedDomain(initial, "localhost", effectivelyLocked = false).isFailure)
    }

    @Test
    fun blockPairedDomainsForPackagesAddsMissingPresetDomainsWithoutRemovingExisting() {
        val currentDomains = setOf("custom.example", "tiktok.com")
        val blockedPackages = setOf("com.zhiliaoapp.musically", "com.reddit.frontpage", "com.twitter.android")

        val missing = PolicyBackupEngine.missingPairedDomainsForPackages(currentDomains, blockedPackages)
        assertEquals(setOf("x.com", "twitter.com", "reddit.com"), missing)

        val synced = PolicyBackupEngine.blockPairedDomainsForPackages(currentDomains, blockedPackages)
        assertEquals(setOf("custom.example", "tiktok.com", "x.com", "twitter.com", "reddit.com"), synced)
    }
}
