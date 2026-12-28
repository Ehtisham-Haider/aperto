# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Phase:** Phase 2–3 (Ed25519 Security Hardening + Native Rust Daemon + Extension/Desktop Wiring)
- **Active Branch:** `feature/extension-daemon-ui-and-dom-tests` (PR #1 merged to `main` at `5366cc7`)
- **Host Environment:** Windows 11 Pro ARM64 (Build 26300), Node.js v22.23.4, pnpm 11.15.1, Python 3.13.1, JDK 17, Rust 1.101.0 (`rustup` installed via winget), MSVC BuildTools 2022 (`Hostarm64\x64` / `x86`; native ARM64 C++ link.exe component not yet installed), Chrome/Edge/Firefox, Git 2.56.1, GitHub CLI 2.108.0 (`Ehtisham-Haider`).
- **Completed:**
  - Independent feature & security audit (`docs/FEATURE_AUDIT.md`)
  - Migrated `@aperto/core` Commitment Lock from symmetric HMAC-SHA256 to **Ed25519 asymmetric digital signatures** (`generateTrustedContactKeyPair`, `issueSignedReleaseToken`, `verifyAndApplyReleaseToken`) with tamper/forgery/expiry/replay tests
  - Installed `Rustlang.Rustup` 1.29.3 (`rustc 1.101.0`) on Windows 11 ARM64 host
  - Expanded `crates/aperto-core` Rust engine (types, YouTube/Instagram/site classifier, scheduler, daily allowance, Ed25519 Commitment Lock, atomic JSON persistence, unit tests)
  - Built `crates/aperto-daemon` native enforcement daemon & loopback HTTP/JSON IPC server (`127.0.0.1:47321`): hosts-file manager with backup/restore/markers, process scanner, live policy API, Ed25519 keygen/release verification
  - Hardened `apps/extension` MV3 (replaced dynamic `innerHTML` with safe DOM `textContent`, added YouTube watch-page title/channel filtering, `chrome.storage.onChanged`, offline-first daemon sync alarm) + expanded automated tests
  - Connected `apps/desktop` to live `aperto-daemon` API with honest online/offline badge, process scan button, and hosts preview
  - Upgraded `.github/workflows/ci.yml` to test & build Rust workspace on both `ubuntu-latest` and `windows-latest`
  - Merged PR #1 (`5366cc7`) with all 3 CI jobs passing (Node 18s, Rust Ubuntu 34s, Rust Windows 1m28s)
  - Added `.github/workflows/release.yml` (Windows x64, Linux x64, macOS ARM64 daemon + MV3 extension ZIP)
  - Added cross-platform service configs (`packaging/linux/aperto-daemon.service`, `packaging/macos/dev.aperto.daemon.plist`, `packaging/windows/register-task.ps1`)
  - Added Android Kotlin policy core (`apps/android/app/src/main/java/dev/aperto/FocusPolicyEngine.kt`)
  - Added MV3 extension popup daemon/lock status + Sync button and DOM behavioral test suite (`6/6` tests)
- **Next:**
  - Verify GitHub Actions CI passes on `feature/ed25519-and-audit` PR and merge to `main`
  - Add Tauri 2 desktop wrapper / Windows ARM64 MSVC component
  - Add Android Kotlin (`UsageStats` + `VpnService`) module, Linux/macOS service definitions, and release packaging scripts
