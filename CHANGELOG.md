# Changelog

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
