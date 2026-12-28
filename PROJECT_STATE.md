# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Release:** **v0.3.0** (in progress from published **v0.2.0** baseline)
- **Latest Published GitHub Release:** [v0.2.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.2.0) (5 verified cross-platform artifacts)
- **Host Environment:** Windows 11 Pro ARM64 (Build 26300), Node.js v22.23.4, pnpm 11.15.1, Python 3.13.1, JDK 17, Rust 1.101.0 (`rustup`), Git 2.56.1, GitHub CLI 2.108.0 (`Ehtisham-Haider`).
- **Completed & Verified:**
  - Independent feature & security audit (`docs/FEATURE_AUDIT.md`)
  - Migrated `@aperto/core` & `crates/aperto-core` Commitment Lock to **asymmetric Ed25519 signatures** (`node:crypto` + `ed25519-dalek`) with forgery, tampering, expiry, and replay-protection tests
  - Built `crates/aperto-daemon` native enforcement daemon (marker-delimited hosts manager with backup/restore, process scanner & safe enforcer, loopback HTTP/JSON IPC server on `127.0.0.1:47321`, `Content-Length` + `Expect: 100-continue` HTTP handling, 5s read timeout)
  - Hardened `apps/extension` MV3 (safe DOM `textContent`, YouTube watch-page title/channel filtering, `chrome.storage.onChanged`, offline-first daemon sync alarm, popup daemon/lock badges + Sync button) + `6/6` VM DOM behavioral tests
  - Connected `apps/desktop` to live `aperto-daemon` API (online/offline badge, process scan, hosts preview, Ed25519 release-token submission, live config sync)
  - Cross-platform native foundations: Android (`AndroidManifest.xml`, `FocusPolicyEngine.kt`, `ApertoVpnService.kt`, `FocusPolicyEngineTest.kt`), iOS (`FocusPolicy.swift`, honest `README.md`), Linux `systemd` unit, macOS `LaunchDaemon` plist, Windows Scheduled Task script
  - Documentation & marketing: `docs/FEATURE_AUDIT.md`, `docs/SECURITY_AND_THREAT_MODEL.md`, `docs/INSTALL.md`, `CHANGELOG.md` v0.2.0, synced `apps/web/index.html` compatibility matrix
  - **6 PRs squash-merged into `main`** with 100% green GitHub Actions CI (`node-workspace` + `rust-workspace` on Ubuntu & Windows)
  - **All 5 cross-platform release artifacts built & verified** (`release.yml` run `52325081074`): `aperto-daemon-windows-arm64.exe`, `aperto-daemon-windows-x64.exe`, `aperto-daemon-linux-x64`, `aperto-daemon-macos-arm64`, `aperto-extension-mv3.zip`
  - **Live native `windows/aarch64` E2E verification** on physical Windows 11 ARM64 host: CLI (`status`, `check-url`, `keygen`, `scan-apps`, `apply-hosts --dry-run`) + HTTP IPC (`GET /api/v1/health`, `POST /api/v1/classify`, `GET /api/v1/apps/scan` [326 processes], `POST /api/v1/apps/enforce`, `POST /api/v1/hosts/preview`) all passed!
- **External / Future-Phase Items:**
  - Local MSVC ARM64 `link.exe` component (if compiling Rust locally without GitHub Actions)
  - Code-signing certificates (Windows Authenticode, macOS notarization) & Apple `FamilyControls` entitlement for iOS
  - Verify `contact@ehtishamhaider.dev` send-as alias before sending any personalized creator outreach emails
