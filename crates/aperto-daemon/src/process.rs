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
}
