use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterDecision {
    Allow,
    Block,
    Friction,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WebsiteCategory {
    Education,
    Programming,
    Productivity,
    Entertainment,
    Gaming,
    Shopping,
    SocialMedia,
    News,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebsiteRule {
    pub pattern: String,
    pub decision: FilterDecision,
    pub category: Option<WebsiteCategory>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubePolicy {
    pub block_entire_site: bool,
    pub block_shorts: bool,
    pub hide_home_feed: bool,
    pub hide_recommendations: bool,
    pub disable_autoplay: bool,
    pub block_gaming: bool,
    pub block_entertainment: bool,
    pub allow_educational: bool,
    pub allow_programming: bool,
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
            block_gaming: true,
            block_entertainment: true,
            allow_educational: true,
            allow_programming: true,
            allowed_channels: vec![
                "MIT OpenCourseWare".into(),
                "3Blue1Brown".into(),
                "Fireship".into(),
                "Computerphile".into(),
            ],
            blocked_channels: vec![],
            allowed_keywords: vec![
                "tutorial".into(),
                "programming".into(),
                "course".into(),
                "lecture".into(),
                "algorithm".into(),
                "rust".into(),
                "typescript".into(),
            ],
            blocked_keywords: vec![
                "prank".into(),
                "reaction".into(),
                "drama".into(),
                "gameplay".into(),
                "stream highlights".into(),
                "shorts".into(),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstagramPolicy {
    pub block_entire_site: bool,
    pub block_reels: bool,
    pub block_explore: bool,
    pub hide_suggested_posts: bool,
    pub blocked_accounts: Vec<String>,
    pub allowed_accounts: Vec<String>,
}

impl Default for InstagramPolicy {
    fn default() -> Self {
        Self {
            block_entire_site: false,
            block_reels: true,
            block_explore: true,
            hide_suggested_posts: true,
            blocked_accounts: vec![],
            allowed_accounts: vec![],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentCandidate {
    pub url: String,
    pub title: Option<String>,
    pub channel: Option<String>,
    pub description: Option<String>,
    pub is_short: Option<bool>,
    pub is_reels: Option<bool>,
    pub is_explore: Option<bool>,
    pub is_home_feed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassificationResult {
    pub decision: FilterDecision,
    pub confidence: f32,
    pub category: WebsiteCategory,
    pub reason: String,
    pub matched_rule: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalMilestone {
    pub id: String,
    pub title: String,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub title: String,
    pub horizon: String,
    pub category: String,
    pub milestones: Vec<GoalMilestone>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItem {
    pub id: String,
    pub goal_id: String,
    pub title: String,
    pub cadence: String,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppRule {
    pub id: String,
    pub name: String,
    pub identifiers: Vec<String>,
    pub category: String,
    pub decision: FilterDecision,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScheduleMode {
    Focus,
    Recreation,
    Exam,
    Study,
    Work,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleWindow {
    pub id: String,
    pub name: String,
    pub mode: ScheduleMode,
    /// 0 = Sunday .. 6 = Saturday
    pub days_of_week: Vec<u8>,
    pub start_minute: u16,
    pub end_minute: u16,
    pub all_day: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyAllowanceState {
    pub daily_limit_minutes: u32,
    pub used_minutes: u32,
    pub reset_hour: u8,
    pub reset_minute: u8,
    pub last_reset_key: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReleaseType {
    Temporary,
    Permanent,
    Emergency,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogEntry {
    pub id: String,
    pub timestamp: DateTime<Utc>,
    pub action: String,
    pub actor: String,
    pub details: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Commitment {
    pub id: String,
    pub name: String,
    pub preset: String,
    pub started_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
    pub active: bool,
    pub trusted_contact_email: Option<String>,
    /// Raw 32-byte Ed25519 public key (lowercase hex). Private key MUST stay off this device.
    pub trusted_public_key_hex: Option<String>,
    pub temporary_release_until: Option<DateTime<Utc>>,
    pub used_nonces: Vec<String>,
    pub audit_log: Vec<AuditLogEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseTokenPayload {
    pub commitment_id: String,
    pub nonce: String,
    pub release_type: ReleaseType,
    pub issued_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub duration_minutes: Option<u32>,
    pub approved_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignedReleaseToken {
    pub payload: ReleaseTokenPayload,
    pub signature_hex: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsState {
    pub total_blocked: u64,
    pub blocked_by_platform: std::collections::BTreeMap<String, u64>,
    pub blocked_by_domain: std::collections::BTreeMap<String, u64>,
    pub daily_counts: std::collections::BTreeMap<String, u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApertoConfig {
    pub enabled: bool,
    pub goals: Vec<Goal>,
    pub tasks: Vec<TaskItem>,
    pub youtube: YouTubePolicy,
    pub instagram: InstagramPolicy,
    pub blocked_domains: Vec<String>,
    pub app_rules: Vec<AppRule>,
    pub schedule_windows: Vec<ScheduleWindow>,
    pub allowance: DailyAllowanceState,
    pub commitment: Option<Commitment>,
    #[serde(default)]
    pub analytics: AnalyticsState,
}

impl Default for ApertoConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            goals: vec![
                Goal {
                    id: "g1".into(),
                    title: "Learn Systems Programming".into(),
                    horizon: "2027 Resolution".into(),
                    category: "programming".into(),
                    milestones: vec![
                        GoalMilestone {
                            id: "m1".into(),
                            title: "Complete Rust Ownership & Borrowing".into(),
                            completed: true,
                        },
                        GoalMilestone {
                            id: "m2".into(),
                            title: "Build native Windows enforcement daemon".into(),
                            completed: false,
                        },
                    ],
                },
                Goal {
                    id: "g2".into(),
                    title: "Ship Open-Source Project (Aperto)".into(),
                    horizon: "Annual Goal".into(),
                    category: "programming".into(),
                    milestones: vec![
                        GoalMilestone {
                            id: "m3".into(),
                            title: "Publish core engine + MV3 extension".into(),
                            completed: true,
                        },
                        GoalMilestone {
                            id: "m4".into(),
                            title: "Release Windows ARM64 & x64 installers".into(),
                            completed: false,
                        },
                    ],
                },
            ],
            tasks: vec![
                TaskItem {
                    id: "t1".into(),
                    goal_id: "g1".into(),
                    title: "Read Rust Book Chapter 10 (Generics & Traits)".into(),
                    cadence: "daily".into(),
                    completed: false,
                },
                TaskItem {
                    id: "t2".into(),
                    goal_id: "g2".into(),
                    title: "Review YouTube Shorts DOM selectors".into(),
                    cadence: "daily".into(),
                    completed: true,
                },
            ],
            youtube: YouTubePolicy::default(),
            instagram: InstagramPolicy::default(),
            blocked_domains: vec![
                "tiktok.com".into(),
                "twitch.tv".into(),
                "netflix.com".into(),
                "facebook.com".into(),
            ],
            app_rules: vec![
                AppRule {
                    id: "app-steam".into(),
                    name: "Steam".into(),
                    identifiers: vec!["steam.exe".into(), "steam".into()],
                    category: "game".into(),
                    decision: FilterDecision::Block,
                },
                AppRule {
                    id: "app-epic".into(),
                    name: "Epic Games Launcher".into(),
                    identifiers: vec!["EpicGamesLauncher.exe".into()],
                    category: "game".into(),
                    decision: FilterDecision::Block,
                },
            ],
            schedule_windows: vec![ScheduleWindow {
                id: "w-focus".into(),
                name: "Deep Focus Morning".into(),
                mode: ScheduleMode::Study,
                days_of_week: vec![1, 2, 3, 4, 5],
                start_minute: 8 * 60,
                end_minute: 12 * 60,
                all_day: false,
                enabled: true,
            }],
            allowance: DailyAllowanceState {
                daily_limit_minutes: 120,
                used_minutes: 0,
                reset_hour: 4,
                reset_minute: 0,
                last_reset_key: Utc::now().format("%Y-%m-%d").to_string(),
            },
            commitment: None,
            analytics: AnalyticsState::default(),
        }
    }
}
