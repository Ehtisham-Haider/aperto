package dev.aperto

/**
 * Pure Kotlin policy engine mirroring `@aperto/core` and `crates/aperto-core`.
 * Intended to back Android's UsageStatsManager, VpnService (DNS/domain filtering),
 * and AccessibilityService (optional Shorts/Reels screen detection).
 */
enum class FilterDecision {
    ALLOW,
    BLOCK,
    FRICTION
}

data class AndroidPolicyConfig(
    val enabled: Boolean = true,
    val blockYouTubeShorts: Boolean = true,
    val blockInstagramReels: Boolean = true,
    val blockInstagramExplore: Boolean = true,
    val blockedDomains: Set<String> = setOf("tiktok.com", "twitch.tv", "netflix.com", "facebook.com"),
    val blockedPackages: Set<String> = setOf("com.zhiliaoapp.musically", "tv.twitch.android.app")
)

data class PolicyTestResult(
    val normalizedTarget: String,
    val kind: String,
    val decision: FilterDecision,
    val reason: String
)

object FocusPolicyEngine {
    fun findMatchingDomainRule(hostname: String, config: AndroidPolicyConfig): String? {
        val host = hostname.trim().lowercase().removeSuffix(".").removePrefix("www.")
        if (host.isEmpty()) return null
        return config.blockedDomains
            .map { it.trim().lowercase().removeSuffix(".").removePrefix("www.") }
            .filter { it.isNotEmpty() }
            .firstOrNull { clean -> host == clean || host.endsWith(".$clean") }
    }

    fun evaluateDomain(hostname: String, config: AndroidPolicyConfig): FilterDecision {
        if (!config.enabled) return FilterDecision.ALLOW
        return if (findMatchingDomainRule(hostname, config) != null) FilterDecision.BLOCK else FilterDecision.ALLOW
    }

    fun evaluatePackage(packageName: String, config: AndroidPolicyConfig): FilterDecision {
        if (!config.enabled) return FilterDecision.ALLOW
        return if (config.blockedPackages.contains(packageName.trim())) {
            FilterDecision.BLOCK
        } else {
            FilterDecision.ALLOW
        }
    }

    fun evaluateUrl(url: String, config: AndroidPolicyConfig): FilterDecision {
        if (!config.enabled) return FilterDecision.ALLOW
        val lower = url.trim().lowercase()
        val withoutScheme = lower.removePrefix("https://").removePrefix("http://")
        val host = withoutScheme.substringBefore('/').substringBefore('?').substringBefore('#').removePrefix("www.")
        val path = "/" + withoutScheme.substringAfter('/', missingDelimiterValue = "")

        if (config.blockYouTubeShorts &&
            (host == "youtube.com" || host.endsWith(".youtube.com")) &&
            path.startsWith("/shorts/")
        ) {
            return FilterDecision.BLOCK
        }
        if (host == "instagram.com" || host.endsWith(".instagram.com")) {
            if (config.blockInstagramReels && (path.startsWith("/reels") || path.startsWith("/reel/"))) {
                return FilterDecision.BLOCK
            }
            if (config.blockInstagramExplore && path.startsWith("/explore")) {
                return FilterDecision.BLOCK
            }
        }
        return evaluateDomain(host, config)
    }

    fun testInput(rawInput: String, config: AndroidPolicyConfig): PolicyTestResult {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) {
            return PolicyTestResult("", "empty", FilterDecision.ALLOW, "Enter a domain or URL to test.")
        }
        val lower = trimmed.lowercase()
        val isUrl = lower.startsWith("http://") || lower.startsWith("https://") || lower.contains("/") || lower.contains("?")
        if (!config.enabled) {
            val normalized = if (isUrl) {
                lower
            } else {
                lower.removePrefix("*.").removePrefix("www.").removeSuffix(".")
            }
            return PolicyTestResult(
                normalizedTarget = normalized,
                kind = if (isUrl) "url" else "domain",
                decision = FilterDecision.ALLOW,
                reason = "Allowed — filtering is currently disabled."
            )
        }

        if (isUrl) {
            val withoutScheme = lower.removePrefix("https://").removePrefix("http://")
            val host = withoutScheme.substringBefore('/').substringBefore('?').substringBefore('#').removePrefix("www.").removeSuffix(".")
            val path = "/" + withoutScheme.substringAfter('/', missingDelimiterValue = "")
            val normalizedUrl = if (lower.startsWith("http://") || lower.startsWith("https://")) lower else "https://$lower"

            if (config.blockYouTubeShorts &&
                (host == "youtube.com" || host.endsWith(".youtube.com")) &&
                path.startsWith("/shorts/")
            ) {
                return PolicyTestResult(normalizedUrl, "url", FilterDecision.BLOCK, "Blocked — matched YouTube Shorts rule.")
            }
            if (host == "instagram.com" || host.endsWith(".instagram.com")) {
                if (config.blockInstagramReels && (path.startsWith("/reels") || path.startsWith("/reel/"))) {
                    return PolicyTestResult(normalizedUrl, "url", FilterDecision.BLOCK, "Blocked — matched Instagram Reels rule.")
                }
                if (config.blockInstagramExplore && path.startsWith("/explore")) {
                    return PolicyTestResult(normalizedUrl, "url", FilterDecision.BLOCK, "Blocked — matched Instagram Explore rule.")
                }
                val matchedDomain = findMatchingDomainRule(host, config)
                if (matchedDomain != null) {
                    return PolicyTestResult(normalizedUrl, "url", FilterDecision.BLOCK, "Blocked — matched domain rule '$matchedDomain'.")
                }
                return PolicyTestResult(
                    normalizedUrl,
                    "url",
                    FilterDecision.ALLOW,
                    "Allowed — Instagram path outside Reels/Explore is permitted."
                )
            }
            val matchedDomain = findMatchingDomainRule(host, config)
            if (matchedDomain != null) {
                return PolicyTestResult(normalizedUrl, "url", FilterDecision.BLOCK, "Blocked — matched domain rule '$matchedDomain'.")
            }
            if ((host == "youtube.com" || host.endsWith(".youtube.com")) && !path.startsWith("/shorts/")) {
                return PolicyTestResult(
                    normalizedUrl,
                    "url",
                    FilterDecision.ALLOW,
                    "Allowed — regular YouTube video/feed path is permitted."
                )
            }
            return PolicyTestResult(normalizedUrl, "url", FilterDecision.ALLOW, "Allowed — no matching block rule for '$host'.")
        }

        val normalizedDomain = PolicyBackupEngine.normalizeDomainRule(trimmed)
        if (normalizedDomain == null) {
            return PolicyTestResult(
                normalizedTarget = trimmed,
                kind = "invalid",
                decision = FilterDecision.ALLOW,
                reason = "Enter a valid domain (e.g. reddit.com) or URL (e.g. https://youtube.com/shorts/abc)."
            )
        }
        val matched = findMatchingDomainRule(normalizedDomain, config)
        return if (matched != null) {
            PolicyTestResult(normalizedDomain, "domain", FilterDecision.BLOCK, "Blocked — matched domain rule '$matched'.")
        } else {
            PolicyTestResult(normalizedDomain, "domain", FilterDecision.ALLOW, "Allowed — '$normalizedDomain' is not in blocked websites.")
        }
    }
}
