mod hosts;
mod media;
mod process;

use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;

use aperto_core::{
    activate_commitment, classify_candidate, evaluate_schedule, generate_trusted_keypair,
    is_commitment_locked, issue_signed_release_token, load_or_default, save_atomic,
    verify_and_apply_release_token, ApertoConfig, ContentCandidate, ReleaseType,
    SignedReleaseToken,
};
use chrono::Utc;
use serde::Deserialize;

fn default_config_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = env::var("APPDATA") {
            return PathBuf::from(appdata).join("Aperto").join("config.json");
        }
    }
    if let Ok(home) = env::var("HOME") {
        return PathBuf::from(home).join(".config").join("aperto").join("config.json");
    }
    PathBuf::from("aperto-config.json")
}

fn default_backup_path() -> PathBuf {
    default_config_path().with_file_name("hosts.backup")
}

fn has_origin_prefix(origin: &str, prefix: &str) -> bool {
    if let Some(rest) = origin.strip_prefix(prefix) {
        rest.is_empty() || rest.starts_with(':') || rest.starts_with('/')
    } else {
        false
    }
}

fn is_allowed_origin(origin: Option<&str>) -> bool {
    match origin {
        None => true,
        Some(o) => {
            has_origin_prefix(o, "http://127.0.0.1")
                || has_origin_prefix(o, "http://localhost")
                || o.starts_with("chrome-extension://")
                || o.starts_with("moz-extension://")
                || o.starts_with("tauri://")
        }
    }
}

fn allowed_origin(origin: Option<&str>) -> String {
    if let Some(o) = origin {
        if is_allowed_origin(Some(o)) {
            return o.to_string();
        }
    }
    "http://127.0.0.1".to_string()
}

fn is_weakening_locked_config(current: &ApertoConfig, next: &ApertoConfig) -> Option<&'static str> {
    if current.enabled && !next.enabled {
        return Some("Commitment Lock is active. Disabling enforcement requires a valid Ed25519 release token from your trusted contact.");
    }
    if current.youtube.block_entire_site && !next.youtube.block_entire_site {
        return Some("Commitment Lock is active. Disabling YouTube site block requires a valid Ed25519 release token.");
    }
    if current.youtube.block_shorts && !next.youtube.block_shorts {
        return Some("Commitment Lock is active. Disabling YouTube Shorts blocking requires a valid Ed25519 release token.");
    }
    if current.youtube.hide_home_feed && !next.youtube.hide_home_feed {
        return Some("Commitment Lock is active. Disabling YouTube Home Feed hiding requires a valid Ed25519 release token.");
    }
    if current.youtube.hide_recommendations && !next.youtube.hide_recommendations {
        return Some("Commitment Lock is active. Disabling YouTube recommendations hiding requires a valid Ed25519 release token.");
    }
    if current.youtube.disable_autoplay && !next.youtube.disable_autoplay {
        return Some("Commitment Lock is active. Re-enabling YouTube autoplay requires a valid Ed25519 release token.");
    }
    if current.youtube.block_gaming && !next.youtube.block_gaming {
        return Some("Commitment Lock is active. Disabling YouTube gaming filter requires a valid Ed25519 release token.");
    }
    if current.instagram.block_entire_site && !next.instagram.block_entire_site {
        return Some("Commitment Lock is active. Disabling Instagram site block requires a valid Ed25519 release token.");
    }
    if current.instagram.block_reels && !next.instagram.block_reels {
        return Some("Commitment Lock is active. Disabling Instagram Reels blocking requires a valid Ed25519 release token.");
    }
    if current.instagram.block_explore && !next.instagram.block_explore {
        return Some("Commitment Lock is active. Disabling Instagram Explore blocking requires a valid Ed25519 release token.");
    }
    if current.instagram.hide_suggested_posts && !next.instagram.hide_suggested_posts {
        return Some("Commitment Lock is active. Disabling Instagram suggested-posts hiding requires a valid Ed25519 release token.");
    }
    if next.allowance.daily_limit_minutes > current.allowance.daily_limit_minutes {
        return Some("Commitment Lock is active. Increasing the daily recreation allowance requires a valid Ed25519 release token.");
    }
    if next.allowance.last_reset_key == current.allowance.last_reset_key
        && next.allowance.used_minutes < current.allowance.used_minutes
    {
        return Some("Commitment Lock is active. Resetting used recreation minutes requires a valid Ed25519 release token.");
    }
    for domain in &current.blocked_domains {
        let low = domain.to_ascii_lowercase();
        if !next.blocked_domains.iter().any(|d| d.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Removing blocked domains requires a valid Ed25519 release token.");
        }
    }
    for channel in &current.youtube.blocked_channels {
        let low = channel.to_ascii_lowercase();
        if !next.youtube.blocked_channels.iter().any(|c| c.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Removing blocked YouTube channels requires a valid Ed25519 release token.");
        }
    }
    for keyword in &current.youtube.blocked_keywords {
        let low = keyword.to_ascii_lowercase();
        if !next.youtube.blocked_keywords.iter().any(|k| k.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Removing blocked YouTube keywords requires a valid Ed25519 release token.");
        }
    }
    for channel in &next.youtube.allowed_channels {
        let low = channel.to_ascii_lowercase();
        if !current.youtube.allowed_channels.iter().any(|c| c.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Adding allowlisted YouTube channels requires a valid Ed25519 release token.");
        }
    }
    for keyword in &next.youtube.allowed_keywords {
        let low = keyword.to_ascii_lowercase();
        if !current.youtube.allowed_keywords.iter().any(|k| k.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Adding allowed YouTube keywords requires a valid Ed25519 release token.");
        }
    }
    for account in &current.instagram.blocked_accounts {
        let low = account.to_ascii_lowercase();
        if !next.instagram.blocked_accounts.iter().any(|a| a.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Removing blocked Instagram accounts requires a valid Ed25519 release token.");
        }
    }
    for account in &next.instagram.allowed_accounts {
        let low = account.to_ascii_lowercase();
        if !current.instagram.allowed_accounts.iter().any(|a| a.to_ascii_lowercase() == low) {
            return Some("Commitment Lock is active. Adding allowlisted Instagram accounts requires a valid Ed25519 release token.");
        }
    }
    for rule in &current.app_rules {
        if rule.decision == aperto_core::FilterDecision::Block {
            let matching = next
                .app_rules
                .iter()
                .find(|r| r.id == rule.id && r.decision == aperto_core::FilterDecision::Block);
            match matching {
                None => {
                    return Some("Commitment Lock is active. Removing blocked app rules requires a valid Ed25519 release token.");
                }
                Some(updated) => {
                    for ident in &rule.identifiers {
                        let low = ident.to_ascii_lowercase();
                        if !updated
                            .identifiers
                            .iter()
                            .any(|i| i.to_ascii_lowercase() == low)
                        {
                            return Some("Commitment Lock is active. Removing process identifiers from a blocked app rule requires a valid Ed25519 release token.");
                        }
                    }
                }
            }
        }
    }
    for window in &current.schedule_windows {
        if window.enabled && window.mode != aperto_core::ScheduleMode::Recreation {
            let preserved = next.schedule_windows.iter().any(|w| {
                w.id == window.id
                    && w.enabled
                    && w.mode != aperto_core::ScheduleMode::Recreation
            });
            if !preserved {
                return Some("Commitment Lock is active. Disabling, removing, or weakening an active focus schedule window requires a valid Ed25519 release token.");
            }
        }
    }
    None
}

fn is_json_content_type(content_type: Option<&str>) -> bool {
    match content_type {
        None => true,
        Some(ct) => ct.trim().to_ascii_lowercase().starts_with("application/json"),
    }
}

fn send_json(stream: &mut TcpStream, status: &str, body: &str, origin: Option<&str>) {
    let allow = allowed_origin(origin);
    let resp = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Access-Control-Allow-Origin: {allow}\r\n\
         Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n\
         {body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivateRequest {
    name: String,
    preset: String,
    trusted_contact_email: Option<String>,
    trusted_public_key_hex: Option<String>,
}

#[derive(Deserialize)]
struct ConsumeRequest {
    minutes: u32,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct YouTubePolicyUpdate {
    block_entire_site: Option<bool>,
    block_shorts: Option<bool>,
    hide_home_feed: Option<bool>,
    hide_recommendations: Option<bool>,
    disable_autoplay: Option<bool>,
    block_gaming: Option<bool>,
    block_entertainment: Option<bool>,
    allow_educational: Option<bool>,
    allow_programming: Option<bool>,
    allowed_channels: Option<Vec<String>>,
    blocked_channels: Option<Vec<String>>,
    allowed_keywords: Option<Vec<String>>,
    blocked_keywords: Option<Vec<String>>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct InstagramPolicyUpdate {
    block_entire_site: Option<bool>,
    block_reels: Option<bool>,
    block_explore: Option<bool>,
    hide_suggested_posts: Option<bool>,
    hide_suggested: Option<bool>,
    allowed_accounts: Option<Vec<String>>,
    blocked_accounts: Option<Vec<String>>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PolicyUpdateRequest {
    enabled: Option<bool>,
    youtube: Option<YouTubePolicyUpdate>,
    instagram: Option<InstagramPolicyUpdate>,
    blocked_domains: Option<Vec<String>>,
}

fn normalize_policy_list(list: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for item in list {
        let trimmed = item.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        let key = trimmed.to_ascii_lowercase();
        if seen.insert(key) {
            out.push(trimmed);
        }
    }
    out
}

fn apply_policy_update(current: &ApertoConfig, req: PolicyUpdateRequest) -> ApertoConfig {
    let mut next = current.clone();
    if let Some(enabled) = req.enabled {
        next.enabled = enabled;
    }
    if let Some(yt) = req.youtube {
        if let Some(v) = yt.block_entire_site {
            next.youtube.block_entire_site = v;
        }
        if let Some(v) = yt.block_shorts {
            next.youtube.block_shorts = v;
        }
        if let Some(v) = yt.hide_home_feed {
            next.youtube.hide_home_feed = v;
        }
        if let Some(v) = yt.hide_recommendations {
            next.youtube.hide_recommendations = v;
        }
        if let Some(v) = yt.disable_autoplay {
            next.youtube.disable_autoplay = v;
        }
        if let Some(v) = yt.block_gaming {
            next.youtube.block_gaming = v;
        }
        if let Some(v) = yt.block_entertainment {
            next.youtube.block_entertainment = v;
        }
        if let Some(v) = yt.allow_educational {
            next.youtube.allow_educational = v;
        }
        if let Some(v) = yt.allow_programming {
            next.youtube.allow_programming = v;
        }
        if let Some(list) = yt.allowed_channels {
            next.youtube.allowed_channels = normalize_policy_list(list);
        }
        if let Some(list) = yt.blocked_channels {
            next.youtube.blocked_channels = normalize_policy_list(list);
        }
        if let Some(list) = yt.allowed_keywords {
            next.youtube.allowed_keywords = normalize_policy_list(list);
        }
        if let Some(list) = yt.blocked_keywords {
            next.youtube.blocked_keywords = normalize_policy_list(list);
        }
    }
    if let Some(ig) = req.instagram {
        if let Some(v) = ig.block_entire_site {
            next.instagram.block_entire_site = v;
        }
        if let Some(v) = ig.block_reels {
            next.instagram.block_reels = v;
        }
        if let Some(v) = ig.block_explore {
            next.instagram.block_explore = v;
        }
        if let Some(v) = ig.hide_suggested_posts.or(ig.hide_suggested) {
            next.instagram.hide_suggested_posts = v;
        }
        if let Some(list) = ig.allowed_accounts {
            next.instagram.allowed_accounts = normalize_policy_list(list);
        }
        if let Some(list) = ig.blocked_accounts {
            next.instagram.blocked_accounts = normalize_policy_list(list);
        }
    }
    if let Some(domains) = req.blocked_domains {
        next.blocked_domains = normalize_policy_list(domains);
    }
    next
}

fn read_http_request(stream: &mut TcpStream) -> Option<(String, String)> {
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
    let mut data = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    let mut header_end: Option<usize> = None;
    let mut content_length: usize = 0;

    loop {
        let n = match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => return None,
        };
        data.extend_from_slice(&chunk[..n]);

        if header_end.is_none() {
            if let Some(pos) = data.windows(4).position(|w| w == b"\r\n\r\n") {
                let end = pos + 4;
                header_end = Some(end);
                let header_str = String::from_utf8_lossy(&data[..pos]);
                for line in header_str.lines() {
                    let lower = line.to_ascii_lowercase();
                    if let Some(val) = lower.strip_prefix("content-length:") {
                        content_length = val.trim().parse::<usize>().unwrap_or(0).min(1024 * 1024);
                    }
                    if lower.starts_with("expect:") && lower.contains("100-continue") {
                        let _ = stream.write_all(b"HTTP/1.1 100 Continue\r\n\r\n");
                        let _ = stream.flush();
                    }
                }
            }
        }

        if let Some(end) = header_end {
            if data.len() >= end + content_length {
                break;
            }
        }

        if data.len() > 2 * 1024 * 1024 {
            return None;
        }
    }

    let end = header_end?;
    let header_block = String::from_utf8_lossy(&data[..end - 4]).to_string();
    let body_end = (end + content_length).min(data.len());
    let body = String::from_utf8_lossy(&data[end..body_end]).trim().to_string();
    Some((header_block, body))
}

fn handle_request(
    mut stream: TcpStream,
    state: Arc<Mutex<ApertoConfig>>,
    config_path: PathBuf,
    auto_enforce_secs: Option<u64>,
) {
    let (header_block, body) = match read_http_request(&mut stream) {
        Some(parsed) => parsed,
        None => return,
    };
    let body = body.as_str();

    let mut header_lines = header_block.lines();
    let req_line = header_lines.next().unwrap_or("");
    let mut req_tokens = req_line.split_whitespace();
    let method = req_tokens.next().unwrap_or("");
    let path = req_tokens.next().unwrap_or("/").split('?').next().unwrap_or("/");

    let origin = header_block.lines().skip(1).find_map(|line| {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("origin:") {
            Some(line[7..].trim().to_string())
        } else {
            None
        }
    });
    let content_type = header_block.lines().skip(1).find_map(|line| {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("content-type:") {
            Some(line[13..].trim().to_string())
        } else {
            None
        }
    });
    let origin_ref = origin.as_deref();

    if method == "OPTIONS" {
        if !is_allowed_origin(origin_ref) {
            send_json(
                &mut stream,
                "403 Forbidden",
                r#"{"ok":false,"error":"Origin not allowed"}"#,
                None,
            );
            return;
        }
        send_json(&mut stream, "204 No Content", "", origin_ref);
        return;
    }

    if matches!(method, "POST" | "PUT") {
        if !is_allowed_origin(origin_ref) {
            send_json(
                &mut stream,
                "403 Forbidden",
                r#"{"ok":false,"error":"Cross-origin mutation rejected"}"#,
                None,
            );
            return;
        }
        if !body.is_empty() && !is_json_content_type(content_type.as_deref()) {
            send_json(
                &mut stream,
                "415 Unsupported Media Type",
                r#"{"ok":false,"error":"Expected Content-Type: application/json"}"#,
                origin_ref,
            );
            return;
        }
    }

    match (method, path) {
        ("GET", "/api/v1/health") => {
            let cfg = state.lock().unwrap();
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            let resp = serde_json::json!({
                "ok": true,
                "service": "aperto-daemon",
                "version": env!("CARGO_PKG_VERSION"),
                "os": std::env::consts::OS,
                "arch": std::env::consts::ARCH,
                "enforcementEnabled": cfg.enabled,
                "commitmentLocked": locked,
                "autoEnforceIntervalSecs": auto_enforce_secs,
                "hostsFilePath": hosts::default_hosts_path().display().to_string(),
                "configPath": config_path.display().to_string(),
            })
            .to_string();
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("GET", "/api/v1/config") => {
            let cfg = state.lock().unwrap();
            let resp = serde_json::to_string(&*cfg).unwrap_or_else(|_| "{}".into());
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("GET", "/api/v1/config/export") => {
            let cfg = state.lock().unwrap();
            let resp = serde_json::to_string_pretty(&*cfg).unwrap_or_else(|_| "{}".into());
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("PUT", "/api/v1/config") => {
            let parsed: ApertoConfig = match serde_json::from_str(body) {
                Ok(c) => c,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "ok": false, "error": format!("Invalid config JSON: {e}") }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let mut cfg = state.lock().unwrap();
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            if let Some(bad) = parsed
                .blocked_domains
                .iter()
                .find(|d| !hosts::is_valid_block_domain(&aperto_core::extract_hostname(d)))
            {
                send_json(
                    &mut stream,
                    "400 Bad Request",
                    &serde_json::json!({
                        "ok": false,
                        "error": format!("Invalid blocked domain entry: {bad}")
                    })
                    .to_string(),
                    origin_ref,
                );
                return;
            }
            if locked {
                if let Some(reason) = is_weakening_locked_config(&cfg, &parsed) {
                    send_json(
                        &mut stream,
                        "403 Forbidden",
                        &serde_json::json!({
                            "ok": false,
                            "error": reason
                        })
                        .to_string(),
                        origin_ref,
                    );
                    return;
                }
            }
            // Never let config update silently erase an active commitment lock or analytics history.
            let mut next = parsed;
            if locked {
                next.commitment = cfg.commitment.clone();
            }
            if next.analytics.total_blocked < cfg.analytics.total_blocked {
                next.analytics = cfg.analytics.clone();
            }
            if let Err(e) = save_atomic(&config_path, &next) {
                send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                );
                return;
            }
            *cfg = next;
            send_json(&mut stream, "200 OK", r#"{"ok":true}"#, origin_ref);
        }
        ("GET", "/api/v1/policy") => {
            let cfg = state.lock().unwrap();
            let resp = serde_json::json!({
                "enabled": cfg.enabled,
                "youtube": cfg.youtube,
                "instagram": cfg.instagram,
                "blockedDomains": cfg.blocked_domains,
                "commitmentLocked": cfg.commitment.as_ref().map(|c| is_commitment_locked(c, Utc::now())).unwrap_or(false),
                "source": "aperto-daemon",
            })
            .to_string();
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("PUT", "/api/v1/policy") => {
            let req: PolicyUpdateRequest = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "ok": false, "error": format!("Invalid policy JSON: {e}") }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let mut cfg = state.lock().unwrap();
            let next = apply_policy_update(&cfg, req);
            if let Some(bad) = next
                .blocked_domains
                .iter()
                .find(|d| !hosts::is_valid_block_domain(&aperto_core::extract_hostname(d)))
            {
                send_json(
                    &mut stream,
                    "400 Bad Request",
                    &serde_json::json!({
                        "ok": false,
                        "error": format!("Invalid blocked domain entry: {bad}")
                    })
                    .to_string(),
                    origin_ref,
                );
                return;
            }
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            if locked {
                if let Some(reason) = is_weakening_locked_config(&cfg, &next) {
                    send_json(
                        &mut stream,
                        "403 Forbidden",
                        &serde_json::json!({
                            "ok": false,
                            "error": reason
                        })
                        .to_string(),
                        origin_ref,
                    );
                    return;
                }
            }
            if let Err(e) = save_atomic(&config_path, &next) {
                send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                );
                return;
            }
            *cfg = next;
            let resp = serde_json::json!({
                "ok": true,
                "enabled": cfg.enabled,
                "youtube": cfg.youtube,
                "instagram": cfg.instagram,
                "blockedDomains": cfg.blocked_domains,
                "commitmentLocked": locked,
                "source": "aperto-daemon",
            })
            .to_string();
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("POST", "/api/v1/classify") => {
            let candidate: ContentCandidate = match serde_json::from_str(body) {
                Ok(c) => c,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "error": format!("Invalid candidate: {e}") }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let cfg = state.lock().unwrap();
            let result = classify_candidate(&candidate, &cfg);
            send_json(&mut stream, "200 OK", &serde_json::to_string(&result).unwrap(), origin_ref);
        }
        ("GET", "/api/v1/schedule") => {
            let mut cfg = state.lock().unwrap();
            let (mode, restrictions_active, remaining) =
                evaluate_schedule(&cfg.schedule_windows.clone(), &mut cfg.allowance, Utc::now());
            let resp = serde_json::json!({
                "activeMode": mode,
                "restrictionsActive": restrictions_active,
                "allowanceRemainingMinutes": remaining,
                "dailyLimitMinutes": cfg.allowance.daily_limit_minutes,
                "usedMinutes": cfg.allowance.used_minutes,
            })
            .to_string();
            send_json(&mut stream, "200 OK", &resp, origin_ref);
        }
        ("POST", "/api/v1/allowance/consume") => {
            let req: ConsumeRequest = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(_) => {
                    send_json(&mut stream, "400 Bad Request", r#"{"error":"Invalid JSON"}"#, origin_ref);
                    return;
                }
            };
            if req.minutes == 0 || req.minutes > 1440 {
                send_json(
                    &mut stream,
                    "400 Bad Request",
                    r#"{"ok":false,"error":"minutes must be between 1 and 1440"}"#,
                    origin_ref,
                );
                return;
            }
            let mut cfg = state.lock().unwrap();
            let _ = evaluate_schedule(&cfg.schedule_windows.clone(), &mut cfg.allowance, Utc::now());
            cfg.allowance.used_minutes = cfg.allowance.used_minutes.saturating_add(req.minutes);
            let _ = save_atomic(&config_path, &cfg);
            let remaining = cfg
                .allowance
                .daily_limit_minutes
                .saturating_sub(cfg.allowance.used_minutes);
            send_json(
                &mut stream,
                "200 OK",
                &serde_json::json!({
                    "ok": true,
                    "usedMinutes": cfg.allowance.used_minutes,
                    "remainingMinutes": remaining,
                    "allowanceRemainingMinutes": remaining,
                    "dailyLimitMinutes": cfg.allowance.daily_limit_minutes,
                })
                .to_string(),
                origin_ref,
            );
        }
        ("GET", "/api/v1/apps/scan") => {
            let cfg = state.lock().unwrap();
            match process::list_running_processes() {
                Ok(running) => {
                    let blocked = process::find_blocked_processes(&running, &cfg.app_rules);
                    send_json(
                        &mut stream,
                        "200 OK",
                        &serde_json::json!({ "ok": true, "runningCount": running.len(), "blockedMatches": blocked }).to_string(),
                        origin_ref,
                    );
                }
                Err(e) => send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("POST", "/api/v1/apps/enforce") => {
            #[derive(Deserialize)]
            struct EnforceReq {
                #[serde(default = "default_true")]
                dry_run: bool,
            }
            fn default_true() -> bool { true }
            let req: EnforceReq = serde_json::from_str(body).unwrap_or(EnforceReq { dry_run: true });
            let cfg = state.lock().unwrap();
            match process::list_running_processes() {
                Ok(running) => {
                    let blocked = process::find_blocked_processes(&running, &cfg.app_rules);
                    let actions = process::enforce_blocked_processes(&blocked, req.dry_run);
                    send_json(
                        &mut stream,
                        "200 OK",
                        &serde_json::json!({ "ok": true, "dryRun": req.dry_run, "actions": actions }).to_string(),
                        origin_ref,
                    );
                }
                Err(e) => send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("POST", "/api/v1/media/scan") => {
            #[derive(Deserialize)]
            struct MediaReq {
                path: String,
                extensions: Option<Vec<String>>,
                #[serde(default = "default_depth")]
                max_depth: usize,
            }
            fn default_depth() -> usize { 3 }
            let req: MediaReq = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "ok": false, "error": format!("Invalid request JSON: {e}") }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let target = PathBuf::from(req.path.trim());
            match media::scan_media_dir(&target, req.extensions.as_deref(), req.max_depth, 1000) {
                Ok(report) => send_json(
                    &mut stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "report": report }).to_string(),
                    origin_ref,
                ),
                Err(e) => send_json(
                    &mut stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("POST", "/api/v1/hosts/preview") => {
            let cfg = state.lock().unwrap();
            let path = hosts::default_hosts_path();
            match hosts::apply_hosts(&path, &default_backup_path(), &cfg.blocked_domains, true) {
                Ok(preview) => send_json(
                    &mut stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "hostsFilePath": path.display().to_string(), "preview": preview }).to_string(),
                    origin_ref,
                ),
                Err(e) => send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("POST", "/api/v1/hosts/apply") => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct ApplyReq {
                #[serde(default = "default_true")]
                dry_run: bool,
            }
            fn default_true() -> bool { true }
            let req: ApplyReq = serde_json::from_str(body).unwrap_or(ApplyReq { dry_run: true });
            let cfg = state.lock().unwrap();
            let path = hosts::default_hosts_path();
            match hosts::apply_hosts(&path, &default_backup_path(), &cfg.blocked_domains, req.dry_run) {
                Ok(result) => send_json(
                    &mut stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "dryRun": req.dry_run, "hostsFilePath": path.display().to_string(), "content": result }).to_string(),
                    origin_ref,
                ),
                Err(e) => send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("POST", "/api/v1/hosts/restore") => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct RestoreReq {
                #[serde(default = "default_true")]
                dry_run: bool,
            }
            fn default_true() -> bool { true }
            let req: RestoreReq = serde_json::from_str(body).unwrap_or(RestoreReq { dry_run: true });
            let cfg = state.lock().unwrap();
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            if locked && !req.dry_run {
                send_json(
                    &mut stream,
                    "403 Forbidden",
                    r#"{"ok":false,"error":"Commitment Lock is active. Restoring the hosts file requires a valid Ed25519 release token."}"#,
                    origin_ref,
                );
                return;
            }
            let path = hosts::default_hosts_path();
            match hosts::restore_hosts(&path, req.dry_run) {
                Ok(result) => send_json(
                    &mut stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "dryRun": req.dry_run, "hostsFilePath": path.display().to_string(), "content": result }).to_string(),
                    origin_ref,
                ),
                Err(e) => send_json(
                    &mut stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "error": e }).to_string(),
                    origin_ref,
                ),
            }
        }
        ("GET", "/api/v1/analytics") => {
            let cfg = state.lock().unwrap();
            let today = Utc::now().format("%Y-%m-%d").to_string();
            let blocked_today = cfg.analytics.daily_counts.get(&today).copied().unwrap_or(0);
            send_json(
                &mut stream,
                "200 OK",
                &serde_json::json!({
                    "ok": true,
                    "blockedToday": blocked_today,
                    "totalBlocked": cfg.analytics.total_blocked,
                    "blockedByPlatform": cfg.analytics.blocked_by_platform,
                    "blockedByDomain": cfg.analytics.blocked_by_domain,
                    "dailyCounts": cfg.analytics.daily_counts,
                })
                .to_string(),
                origin_ref,
            );
        }
        ("POST", "/api/v1/analytics/event") => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct EventReq {
                platform: Option<String>,
                domain: Option<String>,
            }
            let req: EventReq = serde_json::from_str(body).unwrap_or(EventReq {
                platform: None,
                domain: None,
            });
            let mut cfg = state.lock().unwrap();
            let today = Utc::now().format("%Y-%m-%d").to_string();
            cfg.analytics.total_blocked = cfg.analytics.total_blocked.saturating_add(1);
            *cfg.analytics.daily_counts.entry(today.clone()).or_insert(0) += 1;
            if let Some(p) = req.platform.as_deref().map(str::trim).filter(|s| !s.is_empty() && s.len() <= 64) {
                *cfg.analytics.blocked_by_platform.entry(p.to_ascii_lowercase()).or_insert(0) += 1;
            }
            if let Some(d) = req.domain.as_deref().map(aperto_core::extract_hostname).filter(|s| !s.is_empty() && s.len() <= 128) {
                *cfg.analytics.blocked_by_domain.entry(d).or_insert(0) += 1;
            }
            let _ = save_atomic(&config_path, &cfg);
            let blocked_today = cfg.analytics.daily_counts.get(&today).copied().unwrap_or(0);
            send_json(
                &mut stream,
                "200 OK",
                &serde_json::json!({
                    "ok": true,
                    "blockedToday": blocked_today,
                    "totalBlocked": cfg.analytics.total_blocked,
                })
                .to_string(),
                origin_ref,
            );
        }
        ("POST", "/api/v1/commitment/activate") => {
            let req: ActivateRequest = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "ok": false, "error": e.to_string() }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let mut cfg = state.lock().unwrap();
            let already_locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            if already_locked {
                send_json(
                    &mut stream,
                    "403 Forbidden",
                    r#"{"ok":false,"error":"An active Commitment Lock already exists. Release it with a valid Ed25519 token before activating a new one."}"#,
                    origin_ref,
                );
                return;
            }
            let cmt = activate_commitment(
                &req.name,
                &req.preset,
                req.trusted_contact_email,
                req.trusted_public_key_hex,
                Utc::now(),
            );
            cfg.commitment = Some(cmt.clone());
            let _ = save_atomic(&config_path, &cfg);
            send_json(
                &mut stream,
                "200 OK",
                &serde_json::json!({ "ok": true, "commitment": cmt }).to_string(),
                origin_ref,
            );
        }
        ("POST", "/api/v1/commitment/release") => {
            let token: SignedReleaseToken = match serde_json::from_str(body) {
                Ok(t) => t,
                Err(e) => {
                    send_json(
                        &mut stream,
                        "400 Bad Request",
                        &serde_json::json!({ "ok": false, "error": format!("Invalid token JSON: {e}") }).to_string(),
                        origin_ref,
                    );
                    return;
                }
            };
            let mut cfg = state.lock().unwrap();
            if let Some(cmt) = cfg.commitment.as_mut() {
                match verify_and_apply_release_token(cmt, &token, Utc::now()) {
                    Ok(msg) => {
                        let _ = save_atomic(&config_path, &cfg);
                        send_json(
                            &mut stream,
                            "200 OK",
                            &serde_json::json!({ "ok": true, "message": msg }).to_string(),
                            origin_ref,
                        );
                    }
                    Err(err) => {
                        let _ = save_atomic(&config_path, &cfg);
                        send_json(
                            &mut stream,
                            "403 Forbidden",
                            &serde_json::json!({ "ok": false, "error": err }).to_string(),
                            origin_ref,
                        );
                    }
                }
            } else {
                send_json(
                    &mut stream,
                    "404 Not Found",
                    r#"{"ok":false,"error":"No active commitment found"}"#,
                    origin_ref,
                );
            }
        }
        _ => {
            send_json(&mut stream, "404 Not Found", r#"{"error":"Endpoint not found"}"#, origin_ref);
        }
    }
}

fn serve(port: u16, config_path: PathBuf, auto_enforce_secs: Option<u64>) -> Result<(), String> {
    let cfg = load_or_default(&config_path)?;
    let _ = save_atomic(&config_path, &cfg);
    let state = Arc::new(Mutex::new(cfg));
    let active_auto_enforce = auto_enforce_secs.filter(|s| *s >= 5);
    if let Some(interval) = active_auto_enforce {
        let bg_state = Arc::clone(&state);
        thread::spawn(move || loop {
            thread::sleep(std::time::Duration::from_secs(interval));
            let (enabled, rules) = {
                let c = bg_state.lock().unwrap();
                (c.enabled, c.app_rules.clone())
            };
            if !enabled || rules.is_empty() {
                continue;
            }
            if let Ok(running) = process::list_running_processes() {
                let matches = process::find_blocked_processes(&running, &rules);
                if !matches.is_empty() {
                    let actions = process::enforce_blocked_processes(&matches, false);
                    for a in actions {
                        eprintln!("[auto-enforce] {}: {}", a.process_name, a.message);
                    }
                }
            }
        });
        println!("aperto-daemon auto-enforce loop enabled (interval={}s)", interval);
    }
    let addr = format!("127.0.0.1:{port}");
    let listener = TcpListener::bind(&addr).map_err(|e| format!("Failed to bind {addr}: {e}"))?;
    println!(
        "aperto-daemon listening on http://{addr} ({}/{}) config={}",
        std::env::consts::OS,
        std::env::consts::ARCH,
        config_path.display()
    );
    for stream in listener.incoming().flatten() {
        let st = Arc::clone(&state);
        let cp = config_path.clone();
        let ae = active_auto_enforce;
        thread::spawn(move || handle_request(stream, st, cp, ae));
    }
    Ok(())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("status");
    let cfg_path = default_config_path();

    match cmd {
        "serve" => {
            let port = args
                .windows(2)
                .find(|w| w[0] == "--port")
                .and_then(|w| w[1].parse::<u16>().ok())
                .unwrap_or(47321);
            let auto_enforce_secs = args
                .windows(2)
                .find(|w| w[0] == "--auto-enforce-secs")
                .and_then(|w| w[1].parse::<u64>().ok());
            if let Err(e) = serve(port, cfg_path, auto_enforce_secs) {
                eprintln!("Error: {e}");
                std::process::exit(1);
            }
        }
        "status" => {
            let cfg = load_or_default(&cfg_path).unwrap_or_default();
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            println!(
                "{}",
                serde_json::to_string_pretty(&serde_json::json!({
                    "service": "aperto-daemon",
                    "version": env!("CARGO_PKG_VERSION"),
                    "os": std::env::consts::OS,
                    "arch": std::env::consts::ARCH,
                    "configPath": cfg_path.display().to_string(),
                    "enabled": cfg.enabled,
                    "blockedDomains": cfg.blocked_domains.len(),
                    "goals": cfg.goals.len(),
                    "commitmentLocked": locked,
                }))
                .unwrap()
            );
        }
        "check-url" => {
            let url = match args.get(2) {
                Some(u) => u,
                None => {
                    eprintln!("Usage: aperto-daemon check-url <url>");
                    std::process::exit(1);
                }
            };
            let cfg = load_or_default(&cfg_path).unwrap_or_default();
            let candidate = ContentCandidate {
                url: url.clone(),
                title: None,
                channel: None,
                description: None,
                is_short: None,
                is_reels: None,
                is_explore: None,
                is_home_feed: None,
            };
            println!("{}", serde_json::to_string_pretty(&classify_candidate(&candidate, &cfg)).unwrap());
        }
        "apply-hosts" => {
            let dry_run = args.iter().any(|a| a == "--dry-run");
            let cfg = load_or_default(&cfg_path).unwrap_or_default();
            match hosts::apply_hosts(&hosts::default_hosts_path(), &default_backup_path(), &cfg.blocked_domains, dry_run) {
                Ok(out) => println!("{out}"),
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        "restore-hosts" => {
            let dry_run = args.iter().any(|a| a == "--dry-run");
            match hosts::restore_hosts(&hosts::default_hosts_path(), dry_run) {
                Ok(out) => println!("{out}"),
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        "scan-apps" => {
            let cfg = load_or_default(&cfg_path).unwrap_or_default();
            match process::list_running_processes() {
                Ok(running) => {
                    let hits = process::find_blocked_processes(&running, &cfg.app_rules);
                    println!("{}", serde_json::to_string_pretty(&hits).unwrap());
                }
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        "keygen" => {
            let kp = generate_trusted_keypair();
            println!(
                "{}",
                serde_json::to_string_pretty(&serde_json::json!({
                    "algorithm": "Ed25519",
                    "publicKeyHex": kp.public_key_hex,
                    "privateKeyHex": kp.private_key_hex,
                    "warning": "Store privateKeyHex ONLY with your trusted contact off this device."
                }))
                .unwrap()
            );
        }
        "sign-release" => {
            let commitment_id = match args.get(2) {
                Some(v) => v,
                None => {
                    eprintln!("Usage: aperto-daemon sign-release <commitment_id> <private_key_hex> <temporary|permanent|emergency> [approved_by] [ttl_minutes] [duration_minutes]");
                    std::process::exit(1);
                }
            };
            let priv_hex = match args.get(3) {
                Some(v) => v,
                None => {
                    eprintln!("Missing private_key_hex");
                    std::process::exit(1);
                }
            };
            let rtype = match args.get(4).map(|s| s.to_ascii_lowercase()).as_deref() {
                Some("permanent") => ReleaseType::Permanent,
                Some("emergency") => ReleaseType::Emergency,
                _ => ReleaseType::Temporary,
            };
            let approved_by = args.get(5).map(|s| s.as_str()).unwrap_or("trusted-contact");
            let ttl_minutes = args.get(6).and_then(|s| s.parse::<i64>().ok()).unwrap_or(15);
            let duration_minutes = args.get(7).and_then(|s| s.parse::<u32>().ok());
            match issue_signed_release_token(
                commitment_id,
                rtype,
                approved_by,
                priv_hex,
                ttl_minutes,
                duration_minutes,
                Utc::now(),
            ) {
                Ok(tok) => println!("{}", serde_json::to_string_pretty(&tok).unwrap()),
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        "verify-release" => {
            let token_json = match args.get(2) {
                Some(v) => v,
                None => {
                    eprintln!("Usage: aperto-daemon verify-release <token_json>");
                    std::process::exit(1);
                }
            };
            let token: SignedReleaseToken = match serde_json::from_str(token_json) {
                Ok(t) => t,
                Err(e) => {
                    eprintln!("Invalid token JSON: {e}");
                    std::process::exit(1);
                }
            };
            let mut cfg = load_or_default(&cfg_path).unwrap_or_default();
            if let Some(cmt) = cfg.commitment.as_mut() {
                match verify_and_apply_release_token(cmt, &token, Utc::now()) {
                    Ok(msg) => {
                        let _ = save_atomic(&cfg_path, &cfg);
                        println!("{}", serde_json::json!({ "ok": true, "message": msg }));
                    }
                    Err(err) => {
                        let _ = save_atomic(&cfg_path, &cfg);
                        eprintln!("{}", serde_json::json!({ "ok": false, "error": err }));
                        std::process::exit(1);
                    }
                }
            } else {
                eprintln!("No active commitment found in {}", cfg_path.display());
                std::process::exit(1);
            }
        }
        "uninstall" => {
            let dry_run = args.iter().any(|a| a == "--dry-run");
            let restore_hosts_flag = args.iter().any(|a| a == "--restore-hosts");
            let purge_config = args.iter().any(|a| a == "--purge-config");
            let cfg = load_or_default(&cfg_path).unwrap_or_default();
            let locked = cfg
                .commitment
                .as_ref()
                .map(|c| is_commitment_locked(c, Utc::now()))
                .unwrap_or(false);
            if locked && !dry_run {
                eprintln!("{}", serde_json::json!({
                    "ok": false,
                    "error": "Commitment Lock is active. Obtain a valid Ed25519 release token before running uninstall cleanup."
                }));
                std::process::exit(1);
            }
            let mut actions = Vec::new();
            if restore_hosts_flag {
                match hosts::restore_hosts(&hosts::default_hosts_path(), dry_run) {
                    Ok(_) => actions.push(if dry_run { "would_restore_hosts" } else { "restored_hosts" }),
                    Err(e) => {
                        eprintln!("Warning: could not restore hosts file: {e}");
                        actions.push("hosts_restore_failed");
                    }
                }
            }
            if purge_config && cfg_path.exists() {
                if dry_run {
                    actions.push("would_remove_config");
                } else {
                    match std::fs::remove_file(&cfg_path) {
                        Ok(_) => actions.push("removed_config"),
                        Err(e) => {
                            eprintln!("Warning: could not remove config: {e}");
                            actions.push("config_remove_failed");
                        }
                    }
                }
            }
            println!("{}", serde_json::to_string_pretty(&serde_json::json!({
                "ok": true,
                "dryRun": dry_run,
                "commitmentLocked": locked,
                "configPath": cfg_path.display().to_string(),
                "actions": actions,
            })).unwrap());
        }
        _ => {
            eprintln!("Unknown command: {cmd}");
            eprintln!("Usage: aperto-daemon <serve|status|check-url|apply-hosts|restore-hosts|scan-apps|keygen|sign-release|verify-release|uninstall>");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_allowlist_permits_local_and_extensions_only() {
        assert!(is_allowed_origin(None));
        assert!(is_allowed_origin(Some("http://127.0.0.1:4173")));
        assert!(is_allowed_origin(Some("http://localhost:5173")));
        assert!(is_allowed_origin(Some("chrome-extension://abcdef")));
        assert!(is_allowed_origin(Some("tauri://localhost")));
        assert!(!is_allowed_origin(Some("https://evil.example.com")));
        assert!(!is_allowed_origin(Some("http://127.0.0.1.evil.com")));
    }

    #[test]
    fn json_content_type_check_blocks_form_csrf() {
        assert!(is_json_content_type(Some("application/json")));
        assert!(is_json_content_type(Some("application/json; charset=utf-8")));
        assert!(!is_json_content_type(Some("text/plain")));
        assert!(!is_json_content_type(Some("application/x-www-form-urlencoded")));
    }

    #[test]
    fn locked_config_rejects_disabling_or_removing_rules() {
        let current = ApertoConfig::default();
        let mut disabled = current.clone();
        disabled.enabled = false;
        assert!(is_weakening_locked_config(&current, &disabled).is_some());

        let mut dropped_domain = current.clone();
        dropped_domain.blocked_domains.pop();
        assert!(is_weakening_locked_config(&current, &dropped_domain).is_some());

        let mut dropped_app = current.clone();
        dropped_app.app_rules.pop();
        assert!(is_weakening_locked_config(&current, &dropped_app).is_some());

        let mut shorts_off = current.clone();
        shorts_off.youtube.block_shorts = false;
        assert!(is_weakening_locked_config(&current, &shorts_off).is_some());

        let mut reels_off = current.clone();
        reels_off.instagram.block_reels = false;
        assert!(is_weakening_locked_config(&current, &reels_off).is_some());

        let mut more_allowance = current.clone();
        more_allowance.allowance.daily_limit_minutes += 30;
        assert!(is_weakening_locked_config(&current, &more_allowance).is_some());

        let mut strengthened = current.clone();
        strengthened.blocked_domains.push("reddit.com".into());
        assert!(is_weakening_locked_config(&current, &strengthened).is_none());

        let mut dropped_yt_kw = current.clone();
        dropped_yt_kw.youtube.blocked_keywords.pop();
        assert!(is_weakening_locked_config(&current, &dropped_yt_kw).is_some());

        let mut added_yt_allow = current.clone();
        added_yt_allow.youtube.allowed_channels.push("GamingChannel".into());
        assert!(is_weakening_locked_config(&current, &added_yt_allow).is_some());

        let mut added_ig_allow = current.clone();
        added_ig_allow.instagram.allowed_accounts.push("memes".into());
        assert!(is_weakening_locked_config(&current, &added_ig_allow).is_some());

        let mut added_yt_block = current.clone();
        added_yt_block.youtube.blocked_channels.push("DistractionTV".into());
        assert!(is_weakening_locked_config(&current, &added_yt_block).is_none());
        assert!(is_weakening_locked_config(&added_yt_block, &current).is_some());

        let mut disabled_window = current.clone();
        disabled_window.schedule_windows[0].enabled = false;
        assert!(is_weakening_locked_config(&current, &disabled_window).is_some());

        let mut removed_window = current.clone();
        removed_window.schedule_windows.clear();
        assert!(is_weakening_locked_config(&current, &removed_window).is_some());

        let mut downgraded_window = current.clone();
        downgraded_window.schedule_windows[0].mode = aperto_core::ScheduleMode::Recreation;
        assert!(is_weakening_locked_config(&current, &downgraded_window).is_some());

        let mut added_window = current.clone();
        added_window.schedule_windows.push(aperto_core::ScheduleWindow {
            id: "w-evening".into(),
            name: "Evening Study".into(),
            mode: aperto_core::ScheduleMode::Focus,
            days_of_week: vec![1, 2, 3, 4, 5],
            start_minute: 1080,
            end_minute: 1200,
            all_day: false,
            enabled: true,
        });
        assert!(is_weakening_locked_config(&current, &added_window).is_none());

        let mut narrowed_app = current.clone();
        narrowed_app.app_rules[0].identifiers = vec!["other-app.exe".into()];
        assert!(is_weakening_locked_config(&current, &narrowed_app).is_some());

        let mut expanded_app = current.clone();
        expanded_app.app_rules[0].identifiers.push("extra.exe".into());
        assert!(is_weakening_locked_config(&current, &expanded_app).is_none());
    }

    #[test]
    fn apply_policy_update_merges_partial_fields_and_preserves_unrelated_config() {
        let current = ApertoConfig::default();
        let req: PolicyUpdateRequest = serde_json::from_str(
            r#"{
                "youtube": {
                    "blockShorts": true,
                    "blockedChannels": [" @Distraction ", "@distraction", ""],
                    "allowedKeywords": ["rust", "tutorial"]
                },
                "instagram": {
                    "hideSuggested": false,
                    "blockedAccounts": ["spam_acc"]
                },
                "blockedDomains": ["reddit.com", "REDDIT.COM", "tiktok.com"]
            }"#,
        )
        .unwrap();

        let next = apply_policy_update(&current, req);
        assert_eq!(next.enabled, current.enabled);
        assert_eq!(next.app_rules.len(), current.app_rules.len());
        assert_eq!(next.schedule_windows.len(), current.schedule_windows.len());
        assert_eq!(next.youtube.block_gaming, current.youtube.block_gaming);
        assert_eq!(next.youtube.allow_educational, current.youtube.allow_educational);
        assert_eq!(next.youtube.blocked_channels, vec!["@Distraction"]);
        assert_eq!(next.youtube.allowed_keywords, vec!["rust", "tutorial"]);
        assert!(!next.instagram.hide_suggested_posts);
        assert_eq!(next.instagram.blocked_accounts, vec!["spam_acc"]);
        assert_eq!(next.blocked_domains, vec!["reddit.com", "tiktok.com"]);
    }
}
