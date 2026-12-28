use std::fs;
use std::path::Path;

use crate::types::ApertoConfig;

pub fn load_or_default(path: &Path) -> Result<ApertoConfig, String> {
    if !path.exists() {
        return Ok(ApertoConfig::default());
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read config: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse config JSON: {e}"))
}

/// Atomically writes config to disk using a temp file + rename to prevent corruption on crash.
pub fn save_atomic(path: &Path, config: &ApertoConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config directory: {e}"))?;
    }
    let tmp_path = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    fs::write(&tmp_path, json).map_err(|e| format!("Failed to write temp config: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("Failed to commit config file: {e}"))
}
