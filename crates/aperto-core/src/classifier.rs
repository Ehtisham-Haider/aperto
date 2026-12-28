use crate::types::{
    ApertoConfig, ClassificationResult, ContentCandidate, FilterDecision, InstagramPolicy,
    WebsiteCategory, YouTubePolicy,
};

const EDUCATION_TERMS: &[&str] = &[
    "tutorial",
    "course",
    "lecture",
    "learn",
    "explained",
    "documentation",
    "programming",
    "coding",
    "algorithm",
    "rust",
    "typescript",
    "python",
    "architecture",
    "system design",
    "how to",
    "guide",
];

const DISTRACTION_TERMS: &[&str] = &[
    "prank",
    "reaction",
    "drama",
    "gossip",
    "funny moments",
    "compilation",
    "vlog",
    "gameplay",
    "stream highlights",
    "shorts",
    "reels",
    "meme",
];

const GAMING_TERMS: &[&str] = &[
    "gameplay",
    "fortnite",
    "minecraft",
    "valorant",
    "gta",
    "stream highlights",
    "esports",
];

pub fn extract_hostname(input: &str) -> String {
    let trimmed = input.trim().to_ascii_lowercase();
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(&trimmed);
    let host = without_scheme
        .split('/')
        .next()
        .unwrap_or(without_scheme)
        .split(':')
        .next()
        .unwrap_or(without_scheme);
    host.strip_prefix("www.").unwrap_or(host).to_string()
}

pub fn domain_matches(hostname: &str, pattern: &str) -> bool {
    let host = extract_hostname(hostname);
    let pat = extract_hostname(pattern);
    let pat = pat.strip_prefix("*.").unwrap_or(&pat);
    !pat.is_empty() && (host == pat || host.ends_with(&format!(".{pat}")))
}

pub fn categorize_website(url_or_host: &str) -> WebsiteCategory {
    let host = extract_hostname(url_or_host);
    if ["github.com", "gitlab.com", "stackoverflow.com", "docs.rs", "crates.io", "developer.mozilla.org"]
        .iter()
        .any(|d| domain_matches(&host, d))
    {
        return WebsiteCategory::Programming;
    }
    if ["khanacademy.org", "coursera.org", "ocw.mit.edu", "wikipedia.org", "arxiv.org"]
        .iter()
        .any(|d| domain_matches(&host, d))
    {
        return WebsiteCategory::Education;
    }
    if ["twitch.tv", "store.steampowered.com", "epicgames.com", "roblox.com"]
        .iter()
        .any(|d| domain_matches(&host, d))
    {
        return WebsiteCategory::Gaming;
    }
    if ["netflix.com", "youtube.com", "youtu.be", "hulu.com"]
        .iter()
        .any(|d| domain_matches(&host, d))
    {
        return WebsiteCategory::Entertainment;
    }
    if ["instagram.com", "tiktok.com", "facebook.com", "reddit.com", "x.com", "twitter.com"]
        .iter()
        .any(|d| domain_matches(&host, d))
    {
        return WebsiteCategory::SocialMedia;
    }
    WebsiteCategory::Unknown
}

pub fn evaluate_youtube(candidate: &ContentCandidate, policy: &YouTubePolicy) -> ClassificationResult {
    if policy.block_entire_site {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::Entertainment,
            reason: "YouTube is completely blocked by active policy".into(),
            matched_rule: Some("youtube.blockEntireSite".into()),
            source: "hard_rule".into(),
        };
    }

    let lower_url = candidate.url.to_ascii_lowercase();
    if policy.block_shorts && (candidate.is_short.unwrap_or(false) || lower_url.contains("/shorts/")) {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::Entertainment,
            reason: "YouTube Shorts are blocked while full educational videos remain accessible".into(),
            matched_rule: Some("youtube.blockShorts".into()),
            source: "hard_rule".into(),
        };
    }

    if policy.hide_home_feed && candidate.is_home_feed.unwrap_or(false) {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::SocialMedia,
            reason: "YouTube Home Feed is hidden to prevent algorithmic distraction".into(),
            matched_rule: Some("youtube.hideHomeFeed".into()),
            source: "hard_rule".into(),
        };
    }

    if let Some(channel) = candidate.channel.as_deref() {
        let ch_low = channel.trim().to_ascii_lowercase();
        if !ch_low.is_empty() {
            if let Some(b) = policy.blocked_channels.iter().find(|c| c.to_ascii_lowercase() == ch_low) {
                return ClassificationResult {
                    decision: FilterDecision::Block,
                    confidence: 1.0,
                    category: WebsiteCategory::Entertainment,
                    reason: format!("Channel \"{channel}\" is blocked"),
                    matched_rule: Some(b.clone()),
                    source: "channel_list".into(),
                };
            }
            if let Some(a) = policy.allowed_channels.iter().find(|c| c.to_ascii_lowercase() == ch_low) {
                return ClassificationResult {
                    decision: FilterDecision::Allow,
                    confidence: 1.0,
                    category: WebsiteCategory::Education,
                    reason: format!("Channel \"{channel}\" is allowlisted"),
                    matched_rule: Some(a.clone()),
                    source: "channel_list".into(),
                };
            }
        }
    }

    let combined = format!(
        "{} {}",
        candidate.title.as_deref().unwrap_or(""),
        candidate.description.as_deref().unwrap_or("")
    )
    .to_ascii_lowercase();

    if let Some(kw) = policy
        .blocked_keywords
        .iter()
        .find(|k| !k.is_empty() && combined.contains(&k.to_ascii_lowercase()))
    {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 0.9,
            category: WebsiteCategory::Entertainment,
            reason: format!("Matched blocked keyword \"{kw}\""),
            matched_rule: Some(kw.clone()),
            source: "keyword_model".into(),
        };
    }

    if (policy.allow_educational || policy.allow_programming)
        && policy
            .allowed_keywords
            .iter()
            .any(|k| !k.is_empty() && combined.contains(&k.to_ascii_lowercase()))
    {
        return ClassificationResult {
            decision: FilterDecision::Allow,
            confidence: 0.9,
            category: WebsiteCategory::Education,
            reason: "Matched goal-aligned keyword".into(),
            matched_rule: None,
            source: "keyword_model".into(),
        };
    }

    let gaming_hits = GAMING_TERMS.iter().filter(|t| combined.contains(**t)).count();
    if policy.block_gaming && gaming_hits > 0 {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 0.85,
            category: WebsiteCategory::Gaming,
            reason: "Detected gaming content restricted by policy".into(),
            matched_rule: None,
            source: "keyword_model".into(),
        };
    }

    let edu_score = EDUCATION_TERMS.iter().filter(|t| combined.contains(**t)).count();
    let dist_score = DISTRACTION_TERMS.iter().filter(|t| combined.contains(**t)).count();

    if edu_score == 0 && dist_score == 0 {
        return ClassificationResult {
            decision: FilterDecision::Friction,
            confidence: 0.35,
            category: WebsiteCategory::Unknown,
            reason: "Insufficient local metadata to classify confidently".into(),
            matched_rule: None,
            source: "fallback".into(),
        };
    }

    if edu_score > dist_score && (policy.allow_educational || policy.allow_programming) {
        ClassificationResult {
            decision: FilterDecision::Allow,
            confidence: 0.8,
            category: WebsiteCategory::Education,
            reason: format!("Classified locally as educational ({edu_score}:{dist_score})"),
            matched_rule: None,
            source: "keyword_model".into(),
        }
    } else if dist_score >= edu_score && policy.block_entertainment {
        ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 0.8,
            category: WebsiteCategory::Entertainment,
            reason: format!("Classified locally as entertainment ({dist_score}:{edu_score})"),
            matched_rule: None,
            source: "keyword_model".into(),
        }
    } else {
        ClassificationResult {
            decision: FilterDecision::Friction,
            confidence: 0.5,
            category: WebsiteCategory::Unknown,
            reason: "Ambiguous local classification".into(),
            matched_rule: None,
            source: "fallback".into(),
        }
    }
}

pub fn evaluate_instagram(candidate: &ContentCandidate, policy: &InstagramPolicy) -> ClassificationResult {
    if policy.block_entire_site {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::SocialMedia,
            reason: "Instagram is completely blocked by active policy".into(),
            matched_rule: Some("instagram.blockEntireSite".into()),
            source: "hard_rule".into(),
        };
    }

    let lower = candidate.url.to_ascii_lowercase();
    if policy.block_reels
        && (candidate.is_reels.unwrap_or(false) || lower.contains("/reels") || lower.contains("/reel/"))
    {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::SocialMedia,
            reason: "Instagram Reels are blocked while DMs and profiles remain accessible".into(),
            matched_rule: Some("instagram.blockReels".into()),
            source: "hard_rule".into(),
        };
    }

    if policy.block_explore && (candidate.is_explore.unwrap_or(false) || lower.contains("/explore")) {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: WebsiteCategory::SocialMedia,
            reason: "Instagram Explore is blocked to prevent distraction".into(),
            matched_rule: Some("instagram.blockExplore".into()),
            source: "hard_rule".into(),
        };
    }

    ClassificationResult {
        decision: FilterDecision::Allow,
        confidence: 0.7,
        category: WebsiteCategory::SocialMedia,
        reason: "Non-Reels/non-Explore Instagram content allowed".into(),
        matched_rule: None,
        source: "metadata".into(),
    }
}

pub fn classify_candidate(candidate: &ContentCandidate, config: &ApertoConfig) -> ClassificationResult {
    if !config.enabled {
        return ClassificationResult {
            decision: FilterDecision::Allow,
            confidence: 1.0,
            category: categorize_website(&candidate.url),
            reason: "Aperto enforcement is currently disabled".into(),
            matched_rule: None,
            source: "hard_rule".into(),
        };
    }

    let host = extract_hostname(&candidate.url);
    if host.contains("youtube.com") || host == "youtu.be" {
        return evaluate_youtube(candidate, &config.youtube);
    }
    if host.contains("instagram.com") {
        return evaluate_instagram(candidate, &config.instagram);
    }
    if let Some(domain) = config.blocked_domains.iter().find(|d| domain_matches(&host, d)) {
        return ClassificationResult {
            decision: FilterDecision::Block,
            confidence: 1.0,
            category: categorize_website(&host),
            reason: format!("Domain \"{domain}\" is blocked by policy"),
            matched_rule: Some(domain.clone()),
            source: "hard_rule".into(),
        };
    }

    ClassificationResult {
        decision: FilterDecision::Allow,
        confidence: 0.8,
        category: categorize_website(&host),
        reason: "No blocking rule matched".into(),
        matched_rule: None,
        source: "metadata".into(),
    }
}
