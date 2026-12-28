use std::fs;
use std::path::{Path, PathBuf};

pub const START_MARKER: &str = "# >>> APERTO START (managed by aperto-daemon — do not edit manually)";
pub const END_MARKER: &str = "# <<< APERTO END";

pub fn default_hosts_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        PathBuf::from(r"C:\Windows\System32\drivers\etc\hosts")
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from("/etc/hosts")
    }
}

pub fn strip_aperto_section(existing: &str) -> String {
    let mut out = Vec::new();
    let mut inside = false;
    for line in existing.lines() {
        if line.trim() == START_MARKER {
            inside = true;
            continue;
        }
        if line.trim() == END_MARKER {
            inside = false;
            continue;
        }
        if !inside {
            out.push(line);
        }
    }
    let mut joined = out.join("\n");
    while joined.ends_with("\n\n\n") {
        joined.pop();
    }
    if !joined.is_empty() && !joined.ends_with('\n') {
        joined.push('\n');
    }
    joined
}

pub fn is_valid_block_domain(host: &str) -> bool {
    let trimmed = host.trim().to_ascii_lowercase();
    if trimmed.is_empty() || trimmed.len() > 253 {
        return false;
    }
    if matches!(
        trimmed.as_str(),
        "localhost" | "localhost.localdomain" | "ip6-localhost" | "broadcasthost"
    ) || trimmed.ends_with(".localhost")
    {
        return false;
    }
    if trimmed.parse::<std::net::IpAddr>().is_ok() {
        return false;
    }
    if !trimmed.contains('.') {
        return false;
    }
    trimmed.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
    })
}

pub fn render_hosts_with_blocks(existing: &str, domains: &[String]) -> String {
    let cleaned = strip_aperto_section(existing);
    let valid_hosts: Vec<String> = domains
        .iter()
        .map(|raw| aperto_core::extract_hostname(raw))
        .filter(|host| is_valid_block_domain(host))
        .collect();
    if valid_hosts.is_empty() {
        return cleaned;
    }

    let mut block = String::new();
    if !cleaned.is_empty() {
        block.push('\n');
    }
    block.push_str(START_MARKER);
    block.push('\n');

    for host in valid_hosts {
        block.push_str(&format!("0.0.0.0 {host}\n"));
        block.push_str(&format!("0.0.0.0 www.{host}\n"));
        block.push_str(&format!(":: {host}\n"));
        block.push_str(&format!(":: www.{host}\n"));
    }

    block.push_str(END_MARKER);
    block.push('\n');

    format!("{cleaned}{block}")
}

pub fn apply_hosts(hosts_path: &Path, backup_path: &Path, domains: &[String], dry_run: bool) -> Result<String, String> {
    let existing = fs::read_to_string(hosts_path)
        .map_err(|e| format!("Failed to read hosts file ({}): {e}", hosts_path.display()))?;
    let next = render_hosts_with_blocks(&existing, domains);

    if dry_run {
        return Ok(next);
    }

    if !backup_path.exists() {
        if let Some(parent) = backup_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(backup_path, &existing)
            .map_err(|e| format!("Failed to create hosts backup ({}): {e}", backup_path.display()))?;
    }

    fs::write(hosts_path, &next).map_err(|e| {
        format!(
            "Failed to write hosts file ({}): {e}. Run as Administrator to enable OS-level hosts blocking.",
            hosts_path.display()
        )
    })?;
    Ok(next)
}

pub fn restore_hosts(hosts_path: &Path, dry_run: bool) -> Result<String, String> {
    let existing = fs::read_to_string(hosts_path)
        .map_err(|e| format!("Failed to read hosts file ({}): {e}", hosts_path.display()))?;
    let next = strip_aperto_section(&existing);
    if !dry_run {
        fs::write(hosts_path, &next).map_err(|e| {
            format!(
                "Failed to restore hosts file ({}): {e}. Run as Administrator.",
                hosts_path.display()
            )
        })?;
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosts_block_preserves_user_entries_and_restores_cleanly() {
        let original = "127.0.0.1 localhost\n::1 localhost\n10.0.0.5 my-dev-box\n";
        let blocked = render_hosts_with_blocks(original, &["tiktok.com".into(), "twitch.tv".into()]);
        assert!(blocked.contains("10.0.0.5 my-dev-box"));
        assert!(blocked.contains("0.0.0.0 tiktok.com"));
        assert!(blocked.contains("0.0.0.0 www.twitch.tv"));
        assert!(blocked.contains(START_MARKER));
        assert!(blocked.contains(END_MARKER));

        let restored = strip_aperto_section(&blocked);
        assert!(restored.contains("10.0.0.5 my-dev-box"));
        assert!(!restored.contains("tiktok.com"));
        assert!(!restored.contains(START_MARKER));
    }

    #[test]
    fn reapplying_hosts_is_idempotent() {
        let once = render_hosts_with_blocks("127.0.0.1 localhost\n", &["netflix.com".into()]);
        let twice = render_hosts_with_blocks(&once, &["netflix.com".into()]);
        assert_eq!(once, twice);
    }

    #[test]
    fn rejects_localhost_ip_and_injection_domains() {
        assert!(is_valid_block_domain("tiktok.com"));
        assert!(!is_valid_block_domain("localhost"));
        assert!(!is_valid_block_domain("127.0.0.1"));
        assert!(!is_valid_block_domain("::1"));
        assert!(!is_valid_block_domain("evil.com\n1.2.3.4 bank.com"));
        assert!(!is_valid_block_domain("# comment"));
        let rendered = render_hosts_with_blocks(
            "127.0.0.1 localhost\n",
            &[
                "localhost".into(),
                "127.0.0.1".into(),
                "bad.com\n0.0.0.0 github.com".into(),
                "twitch.tv".into(),
            ],
        );
        assert!(rendered.contains("0.0.0.0 twitch.tv"));
        assert!(!rendered.contains("0.0.0.0 localhost"));
        assert!(!rendered.contains("0.0.0.0 github.com"));
    }
}
