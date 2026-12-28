use std::process::Command;

use aperto_core::{AppRule, FilterDecision};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchedProcess {
    pub process_name: String,
    pub rule_name: String,
    pub rule_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnforcementAction {
    pub process_name: String,
    pub rule_name: String,
    pub terminated: bool,
    pub dry_run: bool,
    pub message: String,
}

pub fn list_running_processes() -> Result<Vec<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .output()
            .map_err(|e| format!("Failed to invoke tasklist: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let names = stdout
            .lines()
            .filter_map(|line| {
                let first = line.split(',').next()?;
                let clean = first.trim().trim_matches('"');
                if clean.is_empty() {
                    None
                } else {
                    Some(clean.to_string())
                }
            })
            .collect();
        Ok(names)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let output = Command::new("ps")
            .args(["-eo", "comm="])
            .output()
            .map_err(|e| format!("Failed to invoke ps: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let names = stdout
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect();
        Ok(names)
    }
}

pub fn find_blocked_processes(running: &[String], rules: &[AppRule]) -> Vec<MatchedProcess> {
    let mut matches = Vec::new();
    for proc_name in running {
        let low = proc_name.to_ascii_lowercase();
        for rule in rules {
            if rule.decision != FilterDecision::Block {
                continue;
            }
            if rule.identifiers.iter().any(|id| id.to_ascii_lowercase() == low) {
                matches.push(MatchedProcess {
                    process_name: proc_name.clone(),
                    rule_name: rule.name.clone(),
                    rule_id: rule.id.clone(),
                });
            }
        }
    }
    matches
}

pub fn is_safe_process_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
}

pub fn enforce_blocked_processes(matches: &[MatchedProcess], dry_run: bool) -> Vec<EnforcementAction> {
    let mut actions = Vec::new();
    for m in matches {
        if !is_safe_process_name(&m.process_name) {
            actions.push(EnforcementAction {
                process_name: m.process_name.clone(),
                rule_name: m.rule_name.clone(),
                terminated: false,
                dry_run,
                message: "Skipped unsafe process name".into(),
            });
            continue;
        }
        if dry_run {
            actions.push(EnforcementAction {
                process_name: m.process_name.clone(),
                rule_name: m.rule_name.clone(),
                terminated: false,
                dry_run: true,
                message: format!("Would terminate {} (rule: {})", m.process_name, m.rule_name),
            });
            continue;
        }

        #[cfg(target_os = "windows")]
        let res = Command::new("taskkill")
            .args(["/F", "/IM", &m.process_name])
            .output();
        #[cfg(not(target_os = "windows"))]
        let res = Command::new("pkill")
            .args(["-x", &m.process_name])
            .output();

        match res {
            Ok(out) if out.status.success() => actions.push(EnforcementAction {
                process_name: m.process_name.clone(),
                rule_name: m.rule_name.clone(),
                terminated: true,
                dry_run: false,
                message: format!("Terminated {}", m.process_name),
            }),
            Ok(out) => actions.push(EnforcementAction {
                process_name: m.process_name.clone(),
                rule_name: m.rule_name.clone(),
                terminated: false,
                dry_run: false,
                message: format!(
                    "Failed to terminate {}: {}",
                    m.process_name,
                    String::from_utf8_lossy(&out.stderr).trim()
                ),
            }),
            Err(e) => actions.push(EnforcementAction {
                process_name: m.process_name.clone(),
                rule_name: m.rule_name.clone(),
                terminated: false,
                dry_run: false,
                message: format!("Failed to invoke process killer: {e}"),
            }),
        }
    }
    actions
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_blocked_executable_case_insensitively() {
        let running = vec!["explorer.exe".into(), "Steam.exe".into(), "code.exe".into()];
        let rules = vec![AppRule {
            id: "app-steam".into(),
            name: "Steam".into(),
            identifiers: vec!["steam.exe".into()],
            category: "game".into(),
            decision: FilterDecision::Block,
        }];
        let hits = find_blocked_processes(&running, &rules);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].rule_id, "app-steam");
    }

    #[test]
    fn dry_run_enforcement_and_process_name_validation() {
        assert!(is_safe_process_name("Steam.exe"));
        assert!(!is_safe_process_name("evil.exe; rm -rf /"));
        let hits = vec![MatchedProcess {
            process_name: "Steam.exe".into(),
            rule_name: "Steam".into(),
            rule_id: "app-steam".into(),
        }];
        let actions = enforce_blocked_processes(&hits, true);
        assert_eq!(actions.len(), 1);
        assert!(actions[0].dry_run);
        assert!(!actions[0].terminated);
    }
}
