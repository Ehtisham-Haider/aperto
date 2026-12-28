# Changelog

## [0.9.0] — 2026-12-28
### Changed
- **Pre-1.0 Documentation & State Sync**: Updated `PROJECT_STATE.md`, `NEXT_SESSION.md`, `docs/INSTALL.md`, and workspace versions to `0.9.0` reflecting all 7 prior published releases (`v0.2.0`–`v0.8.0`) and 5-platform automated CI coverage (Node/TS, Rust Ubuntu, Rust Windows, Android Kotlin, iOS Swift).
- **v1.0.0 Readiness Checklist**: Documented exact external prerequisites (code-signing certs, Tauri 2 installer bundling, Apple `FamilyControls` entitlement, Android Compose wrapper, optional E2EE sync relay).

## [0.8.0] — 2026-12-28
### Added
- **Desktop Local Media Scanner UI**: Wired `POST /api/v1/media/scan` into **Websites & Apps** as a read-only folder scanner displaying file count, total size (MB), and escaped matching entries.
- **iOS Swift Policy CI Job**: Added `ios-policy-tests` workflow job on `macos-latest` compiling and testing `apps/ios/ApertoCore/FocusPolicy.swift` on every push and PR (completing full cross-platform test parity across Node/TS, Rust Ubuntu, Rust Windows, Android Kotlin, and iOS Swift).

## [0.7.0] — 2026-12-28
### Added
- **Android Policy CI Job**: Added `android-policy-tests` workflow job compiling and running `FocusPolicyEngine.kt` and `FocusPolicyEngineTest.kt` on every push and PR via Kotlin 2.0.21 + JUnit 4.
- **Local Media Distraction Scanner Foundation**: Added read-only `crates/aperto-daemon/src/media.rs` module and `POST /api/v1/media/scan` IPC endpoint (bounded depth/file limits, extension allowlist, zero content reads) with unit tests.

## [0.6.0] — 2026-12-28
### Added
- **Local Config Export/Import**: Added `GET /api/v1/config/export` daemon endpoint and desktop **Export / Import Policy JSON** controls in **Devices & Privacy**. Imports are verified against active Commitment Locks when connected to `aperto-daemon`.
- **Privacy View Accuracy**: Replaced outdated "Planned (Tauri 2 + Rust)" daemon label with live connection/version status.

### Security
- **Domain Validation on Config Update**: `PUT /api/v1/config` now validates every `blocked_domains` entry with `hosts::is_valid_block_domain` and rejects invalid/injection entries with `400 Bad Request`.
- **Additional XSS Hardening**: Escaped task titles, cadences, and audit log entries with `escapeHtml()` in `apps/desktop/app.js`.

## [0.5.0] — 2026-12-28
### Added
- **Local Focus Analytics Breakdown Card**: Desktop Dashboard now renders live per-platform and top blocked-domain breakdowns from `GET /api/v1/analytics`.
- **Auto-Enforce Health Metadata**: `GET /api/v1/health` now exposes `autoEnforceIntervalSecs`, surfaced directly in the desktop status badge when active.

### Security
- **Desktop XSS Hardening**: Added `escapeHtml()` helper in `apps/desktop/app.js` and escaped dynamic goal, daemon status, scan output, hosts preview, and analytics values interpolated into HTML.

## [0.4.0] — 2026-12-28
### Added
- **Daemon Auto-Enforcement Loop**: Added opt-in `--auto-enforce-secs <N>` flag (minimum 5s) to `aperto-daemon serve` for continuous background scanning and enforcement of blocked applications.
- **Per-Platform & Per-Domain Block Analytics**: Extension content scripts (`youtube`, `instagram`, `website`) now emit explicit `platform` and `domain` metadata on block events for accurate local analytics breakdowns.
- **YouTube SPA Navigation Reliability**: Added `yt-navigate-finish` event listener in `content-youtube.js` to re-evaluate watch pages after client-side metadata transitions.
- **Schedule-Aware Extension Sync**: `apps/extension/background.js` now fetches `/api/v1/schedule` alongside `/api/v1/policy` to keep focus mode and daily allowance state synced offline-first.
- **Desktop Hosts Enforcement Controls**: Added **Apply Hosts** and **Restore Hosts** buttons to the desktop Websites & Apps view, honestly surfacing admin-privilege and Commitment Lock `403` errors.
- **Android & iOS URL Policy Parity**: Added `evaluateUrl` in `FocusPolicyEngine.kt` (with unit tests) and `evaluateURL` in `FocusPolicy.swift` for consistent YouTube Shorts, Instagram Reels, and Explore policy evaluation.

## [0.3.0] — 2026-12-28
### Added
- **Automated GitHub Releases with SHA-256 checksums**: `.github/workflows/release.yml` now generates `SHA256SUMS.txt` and automatically publishes/updates the GitHub Release on every `v*` tag push.
- **Local-only Focus Analytics**: Added `AnalyticsState` to `crates/aperto-core` and new daemon endpoints `GET /api/v1/analytics` and `POST /api/v1/analytics/event` (100% local, zero telemetry).
- **Daemon Hosts Enforcement IPC**: Added `POST /api/v1/hosts/apply` and `POST /api/v1/hosts/restore` (with `dryRun` support and Commitment Lock enforcement on restore).
- **CLI Release Signing & Verification**: Added `aperto-daemon sign-release` and `aperto-daemon verify-release` commands for off-device Ed25519 release token workflows.
- **Extension & Desktop Analytics Sync**: `apps/extension/background.js` reports blocked events to the local daemon (with offline-first fallback); `apps/desktop` displays live blocked-today and total-blocked counts when connected.
- **Version Alignment**: Synchronized workspace, package, extension manifest, and Cargo versions to `0.3.0`.
- **Unit Tests**: Added daemon unit tests for strict origin allowlist, `Content-Type` CSRF checks, hosts domain injection rejection, and locked-config tamper resistance.

### Security
- **Fixed Commitment Lock Overwrite Bypass**: `POST /api/v1/commitment/activate` now rejects overwriting an already active Commitment Lock with `403 Forbidden`.
- **Hardened Locked Config Enforcement**: `PUT /api/v1/config` now rejects disabling enforcement or removing existing blocked domains/app rules while Commitment Lock is active, and prevents silently resetting analytics history.
- **Strict Origin & CSRF Protection**: Mutating `POST`/`PUT` daemon endpoints now reject disallowed `Origin` headers (`403 Forbidden`) using exact host-boundary matching and require `Content-Type: application/json` (`415 Unsupported Media Type`) when a body is sent.
- **Hosts File Injection Protection**: Added `is_valid_block_domain` rejecting `localhost`, IP literals, comments, whitespace, and newline injection in hosts rendering.

## [0.2.0] — 2026-12-28
### Added
- Independent feature & security audit ([docs/FEATURE_AUDIT.md](docs/FEATURE_AUDIT.md)).
- `crates/aperto-core` full Rust engine parity (types, YouTube/Instagram/site classifier, scheduler, daily allowance, atomic JSON persistence, unit tests).
- `crates/aperto-daemon` native OS enforcement daemon:
  - Marker-delimited hosts-file manager with backup and clean rollback.
  - Cross-platform running-process scanner (`tasklist` / `ps`).
  - Loopback HTTP/JSON IPC server (`127.0.0.1:47321`) with origin allowlist and Commitment Lock tamper protection.
  - CLI commands: `serve`, `status`, `check-url`, `apply-hosts`, `restore-hosts`, `scan-apps`, `keygen`.
- Release workflow (`.github/workflows/release.yml`) for Windows x64, Windows ARM64 (`windows-11-arm`), Linux x64, macOS ARM64, and MV3 extension ZIP.
- Cross-platform service definitions (`packaging/linux/aperto-daemon.service`, `packaging/macos/dev.aperto.daemon.plist`, `packaging/windows/register-task.ps1`).
- Android Kotlin policy engine foundation (`apps/android/app/src/main/java/dev/aperto/FocusPolicyEngine.kt`).
- MV3 extension popup daemon/lock badges, manual Sync button, YouTube watch-page title/channel filtering, `chrome.storage.onChanged` live reload, and VM-based DOM behavioral tests (`6/6`).
- Desktop UI wired to live `aperto-daemon` API (online/offline badge, process scan, hosts preview, Ed25519 release-token verification, live config sync).

### Security
- Migrated Commitment Lock from symmetric HMAC-SHA256 to **asymmetric Ed25519** signatures (`node:crypto` & `ed25519-dalek`).
- Replaced dynamic `innerHTML` usage across all MV3 extension content scripts with safe DOM `textContent` APIs.
- Expanded GitHub Actions CI matrix to run Rust tests & release builds on both `ubuntu-latest` and `windows-latest`.

All notable changes to Aperto are documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-28
### Added
- Monorepo structure (`packages/core`, `apps/desktop`, `apps/extension`, `apps/web`, `crates/aperto-core`).
- Brand identity ("Aperto — Open to what matters. Closed to the noise."), brand assets, and UI mockups.
- Complete documentation suite (`docs/`) including PRD, SRS, architecture designs, Mermaid diagrams, security/threat model, privacy policy, and testing strategy.
- `@aperto/core`: Goal management, policy engine, hybrid local content classifier, offline scheduler with daily recreation allowances, Commitment Lock cryptographic single-use release tokens, website categorizer, and isolated social media adapters (YouTube, Instagram, TikTok, Reddit, X, Facebook).
- `@aperto/extension`: Manifest V3 browser extension for selective YouTube/Instagram filtering and website blocking.
- `@aperto/desktop`: Cross-platform desktop UI implementing the Aperto design system and core workflows.
- `@aperto/web`: Landing page with OS/architecture detection, interactive feature demo, platform compatibility matrix, and download hub.
- GitHub Actions CI workflow, issue/PR templates, and New Year 2027 launch marketing kit.
