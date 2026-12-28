//! Aperto native Rust core engine.
//! Mirrors `@aperto/core` domain types for Tauri 2 desktop & OS-native enforcement daemons.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterDecision {
    Allow,
    Block,
    Friction,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YouTubePolicy {
    pub block_entire_site: bool,
    pub block_shorts: bool,
    pub hide_home_feed: bool,
    pub hide_recommendations: bool,
    pub disable_autoplay: bool,
    pub allowed_channels: Vec<String>,
    pub blocked_channels: Vec<String>,
    pub allowed_keywords: Vec<String>,
    pub blocked_keywords: Vec<String>,
}

impl Default for YouTubePolicy {
    fn default() -> Self {
        Self {
            block_entire_site: false,
            block_shorts: true,
            hide_home_feed: true,
            hide_recommendations: true,
            disable_autoplay: true,
            allowed_channels: vec!["MIT OpenCourseWare".into(), "3Blue1Brown".into()],
            blocked_channels: vec![],
            allowed_keywords: vec!["tutorial".into(), "programming".into(), "lecture".into()],
            blocked_keywords: vec!["prank".into(), "reaction".into(), "gameplay".into()],
        }
    }
}

pub fn evaluate_youtube_url(url: &str, policy: &YouTubePolicy) -> FilterDecision {
    if policy.block_entire_site {
        return FilterDecision::Block;
    }
    let lower = url.to_ascii_lowercase();
    if policy.block_shorts && lower.contains("/shorts/") {
        return FilterDecision::Block;
    }
    FilterDecision::Allow
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_shorts_by_default() {
        let policy = YouTubePolicy::default();
        assert_eq!(
            evaluate_youtube_url("https://www.youtube.com/shorts/xyz123", &policy),
            FilterDecision::Block
        );
        assert_eq!(
            evaluate_youtube_url("https://www.youtube.com/watch?v=tutorial123", &policy),
            FilterDecision::Allow
        );
    }
}
