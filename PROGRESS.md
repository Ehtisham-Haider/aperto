# Aperto Progress Tracker

## Phase 1 — Research & Foundation
- [x] Environment inspection (OS, disk, languages, Git, GitHub CLI, browsers, plugins)
- [x] Competitive market research (10+ products)
- [x] Product naming (30 candidates, collision check -> **Aperto**)
- [x] Repository creation (`D:\Aperto` & `Ehtisham-Haider/aperto`)
- [x] Documentation suite & Mermaid architecture diagrams
- [x] Independent Feature Audit (`docs/FEATURE_AUDIT.md`)
- [x] GitHub Actions CI & issue templates (Ubuntu + Windows Rust matrix)

## Phase 2 — Functional Core, Security & Native Daemon
- [x] `@aperto/core`: Goal management, policy engine, classifier, scheduler, daily allowance, **Ed25519 asymmetric Commitment Lock**, platform adapters, website categorizer
- [x] Automated unit tests (`node --test` passing across core + extension)
- [x] `@aperto/extension`: MV3 hardened extension (safe DOM APIs, YouTube watch-page filtering, live storage listener, daemon sync with offline fallback)
- [x] `@aperto/desktop`: Interactive dashboard wired to live `aperto-daemon` loopback API with honest online/offline badge
- [x] `crates/aperto-core`: Full Rust core engine with Ed25519 Commitment Lock, scheduler, classifier, atomic JSON store
- [x] `crates/aperto-daemon`: Native OS enforcement daemon (hosts-file manager with backup/restore, process scanner, HTTP/JSON IPC server)
- [x] Rust toolchain installed on Windows 11 ARM64 host (`rustc 1.101.0`)

## Phase 3 — Packaging, Cross-Platform & Live Verification
- [x] Release automation workflow (Windows ARM64/x64, Linux x64, macOS ARM64, MV3 ZIP) — run `52325081074` GREEN
- [x] Live E2E verification of native `aperto-daemon-windows-arm64.exe` on physical Windows 11 ARM64 host
- [x] Native Android foundation (`AndroidManifest.xml`, `FocusPolicyEngine.kt`, `ApertoVpnService.kt`, unit tests)
- [x] Native iOS foundation (`FocusPolicy.swift`, honest capability README)
- [x] Linux `systemd` unit, macOS `LaunchDaemon` plist, Windows Scheduled Task script
- [x] Installation guide (`docs/INSTALL.md`), threat model (`docs/SECURITY_AND_THREAT_MODEL.md`), `CHANGELOG.md` v0.2.0
- [x] Published GitHub Release `v0.2.0` with 5 verified cross-platform artifacts

## Phase 4 — Security Hardening, Automated Releases & Cross-Platform Parity
- [x] `v0.3.0` (PR #8): Commitment Lock overwrite fix, locked config tamper protection, strict origin/CSRF checks, hosts injection protection, local analytics IPC, CLI `sign-release`/`verify-release`, automated GitHub Releases + `SHA256SUMS.txt`
- [x] `v0.4.0` (PR #9): Opt-in `--auto-enforce-secs` daemon loop, per-platform extension analytics, `yt-navigate-finish` SPA listener, schedule sync, desktop Hosts Apply/Restore controls, Android/iOS URL parity
- [x] `v0.5.0` (PR #11): Desktop XSS hardening (`escapeHtml()`), analytics breakdown card, `autoEnforceIntervalSecs` health metadata
- [x] `v0.6.0` (PR #12): Local config export/import (`GET /api/v1/config/export`), `PUT /api/v1/config` domain validation, privacy view accuracy, full XSS escaping, **live ARM64 binary & SHA-256 E2E verified**
- [ ] `v0.7.0`: Android CI test job, Actions Node 24 upgrade, Tauri 2 packaging, E2EE sync design
- [ ] External blockers: code-signing certs, Apple `FamilyControls` entitlement, verify send-as alias `contact@ehtishamhaider.dev` before sending any creator outreach
