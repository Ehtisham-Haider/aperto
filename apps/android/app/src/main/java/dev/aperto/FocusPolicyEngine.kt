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

object FocusPolicyEngine {
    fun evaluateDomain(hostname: String, config: AndroidPolicyConfig): FilterDecision {
        if (!config.enabled) return FilterDecision.ALLOW
        val host = hostname.trim().lowercase().removeSuffix(".").removePrefix("www.")
        val matched = config.blockedDomains.any { d ->
            val clean = d.trim().lowercase().removeSuffix(".").removePrefix("www.")
            host == clean || host.endsWith(".$clean")
        }
        return if (matched) FilterDecision.BLOCK else FilterDecision.ALLOW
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
        val host = withoutScheme.substringBefore('/').substringBefore('?').removePrefix("www.")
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
}
