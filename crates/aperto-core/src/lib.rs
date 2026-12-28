//! Aperto native Rust core engine.
//! Mirrors `@aperto/core` domain types with Ed25519 asymmetric Commitment Lock,
//! local-first classification, offline scheduling, and atomic persistence.

pub mod classifier;
pub mod commitment;
pub mod scheduler;
pub mod store;
pub mod types;

pub use classifier::*;
pub use commitment::*;
pub use scheduler::*;
pub use store::*;
pub use types::*;

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{TimeZone, Utc};

    #[test]
    fn youtube_blocks_shorts_and_allows_tutorials() {
        let cfg = ApertoConfig::default();
        let short = ContentCandidate {
            url: "https://www.youtube.com/shorts/xyz123".into(),
            title: Some("Quick tip".into()),
            channel: None,
            description: None,
            is_short: Some(true),
            is_reels: None,
            is_explore: None,
            is_home_feed: None,
        };
        assert_eq!(classify_candidate(&short, &cfg).decision, FilterDecision::Block);

        let tut = ContentCandidate {
            url: "https://www.youtube.com/watch?v=abc".into(),
            title: Some("Rust Ownership Tutorial".into()),
            channel: Some("MIT OpenCourseWare".into()),
            description: None,
            is_short: Some(false),
            is_reels: None,
            is_explore: None,
            is_home_feed: Some(false),
        };
        assert_eq!(classify_candidate(&tut, &cfg).decision, FilterDecision::Allow);
    }

    #[test]
    fn ed25519_commitment_lock_blocks_forgery_expiry_and_replay() {
        let trusted = generate_trusted_keypair();
        let attacker = generate_trusted_keypair();
        let now = Utc.with_ymd_and_hms(2026, 12, 28, 12, 0, 0).unwrap();

        let mut cmt = activate_commitment(
            "Q1 2027 Sprint",
            "1_month",
            Some("mentor@example.com".into()),
            Some(trusted.public_key_hex.clone()),
            now,
        );
        assert!(is_commitment_locked(&cmt, now));

        let forged = issue_signed_release_token(
            &cmt.id,
            ReleaseType::Permanent,
            "attacker",
            &attacker.private_key_hex,
            15,
            None,
            now,
        )
        .unwrap();
        assert!(verify_and_apply_release_token(&mut cmt, &forged, now).is_err());
        assert!(is_commitment_locked(&cmt, now));

        let expired = issue_signed_release_token(
            &cmt.id,
            ReleaseType::Permanent,
            "mentor@example.com",
            &trusted.private_key_hex,
            5,
            None,
            now,
        )
        .unwrap();
        assert!(verify_and_apply_release_token(&mut cmt, &expired, now + chrono::Duration::minutes(10)).is_err());

        let valid = issue_signed_release_token(
            &cmt.id,
            ReleaseType::Temporary,
            "mentor@example.com",
            &trusted.private_key_hex,
            15,
            Some(30),
            now,
        )
        .unwrap();
        assert!(verify_and_apply_release_token(&mut cmt, &valid, now + chrono::Duration::minutes(2)).is_ok());
        assert!(!is_commitment_locked(&cmt, now + chrono::Duration::minutes(10)));
        assert!(is_commitment_locked(&cmt, now + chrono::Duration::minutes(40)));
        // Replay blocked
        assert!(verify_and_apply_release_token(&mut cmt, &valid, now + chrono::Duration::minutes(3)).is_err());
    }

    #[test]
    fn scheduler_resets_allowance_and_handles_overnight() {
        let mut allowance = DailyAllowanceState {
            daily_limit_minutes: 60,
            used_minutes: 60,
            reset_hour: 4,
            reset_minute: 0,
            last_reset_key: "2026-12-28".into(),
        };
        let overnight = ScheduleWindow {
            id: "w-night".into(),
            name: "Sleep".into(),
            mode: ScheduleMode::Focus,
            days_of_week: vec![1], // Monday
            start_minute: 22 * 60,
            end_minute: 6 * 60,
            all_day: false,
            enabled: true,
        };
        let mon_night = Utc.with_ymd_and_hms(2026, 12, 28, 23, 0, 0).unwrap();
        let (_, active, rem) = evaluate_schedule(&[overnight.clone()], &mut allowance, mon_night);
        assert!(active);
        assert_eq!(rem, 0);

        let tue_morning = Utc.with_ymd_and_hms(2026, 12, 29, 5, 0, 0).unwrap();
        let (_, active2, rem2) = evaluate_schedule(&[overnight], &mut allowance, tue_morning);
        assert!(active2);
        assert_eq!(rem2, 60);
    }
}
