use std::fs;
use std::path::Path;

use serde::Serialize;

pub const DEFAULT_MEDIA_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "avi", "mov", "wmv", "webm", "flv", "m4v",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFileEntry {
    pub file_name: String,
    pub extension: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaScanReport {
    pub scanned_path: String,
    pub files_checked: usize,
    pub match_count: usize,
    pub total_size_bytes: u64,
    pub matches: Vec<MediaFileEntry>,
    pub truncated: bool,
}

pub fn is_media_file(path: &Path, extensions: &[String]) -> Option<String> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if extensions.iter().any(|e| e.trim().trim_start_matches('.').to_ascii_lowercase() == ext) {
        Some(ext)
    } else {
        None
    }
}

pub fn scan_media_dir(
    root: &Path,
    custom_extensions: Option<&[String]>,
    max_depth: usize,
    max_files: usize,
) -> Result<MediaScanReport, String> {
    if !root.exists() {
        return Err(format!("Directory does not exist: {}", root.display()));
    }
    if !root.is_dir() {
        return Err(format!("Path is not a directory: {}", root.display()));
    }
    let extensions: Vec<String> = match custom_extensions {
        Some(exts) if !exts.is_empty() => exts.to_vec(),
        _ => DEFAULT_MEDIA_EXTENSIONS.iter().map(|s| (*s).to_string()).collect(),
    };

    let mut files_checked = 0usize;
    let mut matches = Vec::new();
    let mut total_size_bytes = 0u64;
    let mut truncated = false;

    walk(
        root,
        0,
        max_depth.min(6),
        max_files.clamp(1, 5000),
        &extensions,
        &mut files_checked,
        &mut matches,
        &mut total_size_bytes,
        &mut truncated,
    );

    Ok(MediaScanReport {
        scanned_path: root.display().to_string(),
        files_checked,
        match_count: matches.len(),
        total_size_bytes,
        matches,
        truncated,
    })
}

#[allow(clippy::too_many_arguments)]
fn walk(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    max_files: usize,
    extensions: &[String],
    files_checked: &mut usize,
    matches: &mut Vec<MediaFileEntry>,
    total_size_bytes: &mut u64,
    truncated: &mut bool,
) {
    if depth > max_depth || *files_checked >= max_files {
        if *files_checked >= max_files {
            *truncated = true;
        }
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if *files_checked >= max_files {
            *truncated = true;
            return;
        }
        let path = entry.path();
        if path.is_dir() {
            walk(
                &path,
                depth + 1,
                max_depth,
                max_files,
                extensions,
                files_checked,
                matches,
                total_size_bytes,
                truncated,
            );
        } else if path.is_file() {
            *files_checked += 1;
            if let Some(ext) = is_media_file(&path, extensions) {
                let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
                *total_size_bytes = total_size_bytes.saturating_add(size_bytes);
                let file_name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("unknown")
                    .to_string();
                matches.push(MediaFileEntry {
                    file_name,
                    extension: ext,
                    size_bytes,
                });
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_media_extensions_case_insensitively() {
        let exts = vec!["mp4".into(), "mkv".into()];
        assert_eq!(is_media_file(Path::new("movie.MP4"), &exts).as_deref(), Some("mp4"));
        assert_eq!(is_media_file(Path::new("notes.txt"), &exts), None);
    }

    #[test]
    fn scans_temp_directory_read_only() {
        let dir = std::env::temp_dir().join(format!("aperto_media_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("clip.mp4"), b"12345").unwrap();
        fs::write(dir.join("notes.md"), b"hello").unwrap();

        let report = scan_media_dir(&dir, None, 2, 100).unwrap();
        assert_eq!(report.files_checked, 2);
        assert_eq!(report.match_count, 1);
        assert_eq!(report.total_size_bytes, 5);
        assert_eq!(report.matches[0].file_name, "clip.mp4");
        let _ = fs::remove_dir_all(&dir);
    }
}
