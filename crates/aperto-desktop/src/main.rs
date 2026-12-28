#![cfg_attr(all(target_os = "windows", not(debug_assertions)), windows_subsystem = "windows")]

use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::Duration;

const INDEX_HTML: &str = include_str!("../../../apps/desktop/index.html");
const STYLES_CSS: &str = include_str!("../../../apps/desktop/styles.css");
const APP_JS: &str = include_str!("../../../apps/desktop/app.js");

const DEFAULT_DAEMON_PORT: u16 = 47321;
const DEFAULT_UI_PORT: u16 = 47322;

fn content_type_for(path: &str) -> (&'static str, &'static str) {
    match path {
        "/" | "/index.html" => ("text/html; charset=utf-8", INDEX_HTML),
        "/styles.css" => ("text/css; charset=utf-8", STYLES_CSS),
        "/app.js" => ("application/javascript; charset=utf-8", APP_JS),
        _ => ("", ""),
    }
}

fn is_daemon_running(port: u16) -> bool {
    let addr = format!("127.0.0.1:{port}");
    let mut stream = match TcpStream::connect_timeout(
        &addr.parse().unwrap(),
        Duration::from_millis(350),
    ) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let req = format!(
        "GET /api/v1/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 512];
    let n = stream.read(&mut buf).unwrap_or(0);
    let resp = String::from_utf8_lossy(&buf[..n]);
    resp.contains("200 OK") && resp.contains("aperto-daemon")
}

fn find_daemon_binary() -> Option<PathBuf> {
    let bin_name = if cfg!(target_os = "windows") {
        "aperto-daemon.exe"
    } else {
        "aperto-daemon"
    };

    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join(bin_name);
            if sibling.exists() {
                return Some(sibling);
            }
        }
    }

    if let Ok(path_var) = env::var("PATH") {
        for dir in env::split_paths(&path_var) {
            let candidate = dir.join(bin_name);
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

fn spawn_daemon(daemon_bin: &Path, port: u16, auto_enforce_secs: u64) -> Option<Child> {
    let mut cmd = Command::new(daemon_bin);
    cmd.args([
        "serve",
        "--port",
        &port.to_string(),
        "--auto-enforce-secs",
        &auto_enforce_secs.to_string(),
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn().ok()
}

fn profile_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(local) = env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join("Aperto").join("WebViewProfile");
        }
    }
    if let Ok(home) = env::var("HOME") {
        return PathBuf::from(home).join(".local").join("share").join("aperto").join("profile");
    }
    env::temp_dir().join("aperto-profile")
}

fn find_app_browser() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let candidates = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
        ];
        for c in candidates {
            let p = PathBuf::from(c);
            if p.exists() {
                return Some(p);
            }
        }
        return None;
    }
    #[cfg(target_os = "macos")]
    {
        let candidates = [
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ];
        for c in candidates {
            let p = PathBuf::from(c);
            if p.exists() {
                return Some(p);
            }
        }
        return None;
    }
    #[cfg(target_os = "linux")]
    {
        let candidates = ["microsoft-edge", "google-chrome", "chromium", "chromium-browser", "brave-browser"];
        if let Ok(path_var) = env::var("PATH") {
            for name in candidates {
                for dir in env::split_paths(&path_var) {
                    let p = dir.join(name);
                    if p.exists() {
                        return Some(p);
                    }
                }
            }
        }
        None
    }
}

fn launch_ui_window(url: &str) -> Option<Child> {
    if let Some(browser) = find_app_browser() {
        let profile = profile_dir();
        let _ = std::fs::create_dir_all(&profile);
        let mut cmd = Command::new(browser);
        cmd.arg(format!("--app={url}"))
            .arg(format!("--user-data-dir={}", profile.display()))
            .arg("--no-first-run")
            .arg("--no-default-browser-check")
            .arg("--window-size=1220,820");
        return cmd.spawn().ok();
    }

    #[cfg(target_os = "windows")]
    {
        return Command::new("cmd").args(["/C", "start", "", url]).spawn().ok();
    }
    #[cfg(target_os = "macos")]
    {
        return Command::new("open").arg(url).spawn().ok();
    }
    #[cfg(target_os = "linux")]
    {
        return Command::new("xdg-open").arg(url).spawn().ok();
    }
}

fn handle_ui_request(mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let mut buf = [0u8; 2048];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req = String::from_utf8_lossy(&buf[..n]);
    let req_line = req.lines().next().unwrap_or("");
    let raw_path = req_line.split_whitespace().nth(1).unwrap_or("/");
    let path = raw_path.split('?').next().unwrap_or("/");

    if path == "/health" {
        let body = r#"{"ok":true,"service":"aperto-desktop"}"#;
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    let (mime, body) = content_type_for(path);
    if mime.is_empty() {
        let msg = "Not Found";
        let resp = format!(
            "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            msg.len(),
            msg
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    let resp = format!(
        "HTTP/1.1 200 OK\r\n\
         Content-Type: {mime}\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Referrer-Policy: no-referrer\r\n\
         Cache-Control: no-store\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n\
         {body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn bind_ui_listener(preferred_port: u16) -> Result<(TcpListener, u16), String> {
    if let Ok(l) = TcpListener::bind(format!("127.0.0.1:{preferred_port}")) {
        let port = l.local_addr().map_err(|e| e.to_string())?.port();
        return Ok((l, port));
    }
    let l = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Failed to bind local UI server: {e}"))?;
    let port = l.local_addr().map_err(|e| e.to_string())?.port();
    Ok((l, port))
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.iter().any(|a| a == "--check") {
        assert!(!INDEX_HTML.is_empty(), "Embedded index.html is empty");
        assert!(!STYLES_CSS.is_empty(), "Embedded styles.css is empty");
        assert!(!APP_JS.is_empty(), "Embedded app.js is empty");
        println!(
            "aperto-desktop {} ({}/{}) embedded assets verified (html={}B css={}B js={}B)",
            env!("CARGO_PKG_VERSION"),
            env::consts::OS,
            env::consts::ARCH,
            INDEX_HTML.len(),
            STYLES_CSS.len(),
            APP_JS.len()
        );
        return;
    }

    let no_window = args.iter().any(|a| a == "--no-window");
    let daemon_port = DEFAULT_DAEMON_PORT;

    let mut _daemon_child = None;
    if !is_daemon_running(daemon_port) {
        if let Some(bin) = find_daemon_binary() {
            _daemon_child = spawn_daemon(&bin, daemon_port, 30);
            for _ in 0..15 {
                if is_daemon_running(daemon_port) {
                    break;
                }
                thread::sleep(Duration::from_millis(120));
            }
        }
    }

    let (listener, ui_port) = match bind_ui_listener(DEFAULT_UI_PORT) {
        Ok(pair) => pair,
        Err(e) => {
            eprintln!("Error: {e}");
            std::process::exit(1);
        }
    };
    let url = format!("http://127.0.0.1:{ui_port}/");
    println!("aperto-desktop serving UI at {url}");

    if !no_window {
        let ui_url = url.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(150));
            let _ = launch_ui_window(&ui_url);
        });
    }

    for stream in listener.incoming().flatten() {
        thread::spawn(move || handle_ui_request(stream));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_assets_are_present_and_mapped() {
        let (mime_html, body_html) = content_type_for("/");
        assert_eq!(mime_html, "text/html; charset=utf-8");
        assert!(body_html.contains("Aperto"));

        let (mime_css, body_css) = content_type_for("/styles.css");
        assert_eq!(mime_css, "text/css; charset=utf-8");
        assert!(!body_css.is_empty());

        let (mime_js, body_js) = content_type_for("/app.js");
        assert_eq!(mime_js, "application/javascript; charset=utf-8");
        assert!(body_js.contains("DAEMON_BASE"));

        let (mime_missing, _) = content_type_for("/does-not-exist");
        assert!(mime_missing.is_empty());
    }

    #[test]
    fn binds_loopback_ui_listener() {
        let (_listener, port) = bind_ui_listener(0).expect("ephemeral bind should succeed");
        assert!(port > 0);
    }
}
