# Aperto — Production Readiness Audit

> **Audit Date:** 2026-12-28
> **Audited Commit:** `6a7f857` (tag `v0.9.0`)
> **Audit Environment:** Windows 11 ARM64 (`aarch64-pc-windows-msvc`), Node.js, pnpm 11.15.1, JDK 17, Rust 1.101.0 (`aarch64-pc-windows-msvc` + `x86_64-pc-windows-msvc` targets installed; MSVC `link.exe` not installed locally — Rust builds & tests verified via GitHub Actions runners)

## Executive Summary

Aperto v0.9.0 has a **solid shared core and working background daemon** (`packages/core`, `crates/aperto-core`, `crates/aperto-daemon`, and `apps/extension`), but it is **NOT yet a complete, user-installable cross-platform product**.

Previous release notes accurately noted CI green across 5 platforms, which created the appearance of near-1.0 completeness. In reality:
- **`apps/desktop`** is 3 static files (`index.html`, `styles.css`, `app.js`) served over localhost — **no native desktop executable, no tray/window wrapper, no installer, and fake pre-populated demo state** (showing an active Commitment Lock even on fresh launch).
- **`apps/android`** is a Kotlin policy library (`FocusPolicyEngine.kt`), a unit test, and a 35-line `ApertoVpnService.kt` scaffold — **no Gradle project, no `MainActivity`, no UI, no APK**.
- **`apps/ios`** is a single Swift policy file (`FocusPolicy.swift`) — **no SwiftUI app, no Xcode/SwiftPM app target, no `FamilyControls`/`ManagedSettings`/`DeviceActivity` integration**.
- **`packaging/`** contains only raw service templates (`register-task.ps1`, `aperto-daemon.service`, `dev.aperto.daemon.plist`) — **no installers** (`.exe`/`.msi`, `.deb`/`.rpm`/AppImage, `.app`/`.dmg`).

## Component-by-Component Verification Matrix

Legend: **Real** (working, runnable implementation) | **Partial** (real code with major gaps) | **Stub/Library** (library/scaffold only, not an installable app) | **Missing** (does not exist)

| Area | Status | Actual Classification | Evidence | Gaps to Close |
|---|---|---|---|---|
| **Complete Desktop Application** | **Partial** | Static web SPA (`apps/desktop`) | `apps/desktop/{index.html,styles.css,app.js,build.mjs}` | No native app executable, no daemon auto-start/supervision, fake default active commitment lock on fresh launch. |
| **Windows Native Installer (ARM64 & x64)** | **Missing** | Raw PowerShell task script only | `packaging/windows/register-task.ps1` | No NSIS/WiX installer, no Start Menu/Desktop shortcuts, no safe upgrade/rollback/uninstall flow. |
| **Windows Background Service** | **Partial** | Scheduled Task script | `packaging/windows/register-task.ps1` | Only creates a logon task pointing to `target\release\aperto-daemon.exe`; not integrated with an installer or health check. |
| **Desktop-to-Daemon Integration** | **Real** | Live HTTP loopback IPC (`127.0.0.1:47321`) | `apps/desktop/app.js`, `crates/aperto-daemon/src/main.rs` | Works when daemon is manually launched; fails silently into standalone mode when daemon isn't running. |
| **Browser Extension Installation** | **Real (Unpacked/ZIP)** | Working MV3 extension | `apps/extension/`, `aperto-extension-mv3.zip` in releases | Works via Developer Mode / Load Unpacked. Automatic silent installation is restricted by Chrome/Edge policies (must be documented honestly). |
| **Actual Restriction Enforcement** | **Real (Daemon + Extension)** | Hosts file + process scan/kill + MV3 DOM/URL blocking | `crates/aperto-daemon/src/{hosts,process}.rs`, `apps/extension/content-*.js` | Works when daemon runs elevated (hosts) and extension is loaded. No DNS-level proxy or Win32 job/service watchdog yet. |
| **Persistent User Configuration** | **Real (Daemon)** / **Partial (Desktop)** | Atomic JSON file (`%APPDATA%\Aperto\config.json`) + `localStorage` | `crates/aperto-core/src/store.rs`, `apps/desktop/app.js` | Desktop falls back to `localStorage` with hardcoded demo state when daemon is offline. |
| **Application Restrictions** | **Real** | Process enumeration & `taskkill`/`pkill` | `crates/aperto-daemon/src/process.rs` | Auto-enforce loop only runs if `--auto-enforce-secs` is explicitly passed. |
| **Goal Management** | **Partial** | Implemented in `@aperto/core` & desktop UI | `packages/core/src/goals.ts`, `apps/desktop/app.js` | Works in desktop UI and core library; full Rust-side CRUD not yet exposed through dedicated IPC endpoints (uses full config PUT). |
| **Scheduling & Recreation Allowance** | **Real** | Core engine + daemon `/schedule` & `/allowance/consume` | `crates/aperto-core/src/scheduler.rs`, `crates/aperto-daemon/src/main.rs` | Daily limit could be increased via `PUT /config` while Commitment Lock is active (security gap identified below). |
| **Commitment Lock (Ed25519)** | **Real** | Asymmetric Ed25519 single-use signed release tokens | `crates/aperto-core/src/commitment.rs`, `packages/core/src/commitment.ts` | Core crypto is real. `is_weakening_locked_config` previously missed YouTube/Instagram flags and allowance increases. |
| **Trusted-Contact Release** | **Real (CLI + IPC)** | Off-device `keygen` / `sign-release` + `verify-release` | `crates/aperto-daemon/src/main.rs` | Works end-to-end. No hosted relay/email flow (deliberately local-first). |
| **Android Application** | **Stub/Library** | Kotlin policy library + minimal `VpnService` | `apps/android/app/src/main/java/dev/aperto/` | Missing Gradle wrapper/scripts, `MainActivity`, Jetpack Compose UI, foreground notification, real DNS packet loop, and APK build. |
| **iOS Application** | **Stub/Library** | Single Swift policy file | `apps/ios/ApertoCore/FocusPolicy.swift` | Missing SwiftUI app, Xcode/SwiftPM app target, `FamilyControls` / `ManagedSettings` / `DeviceActivity`, and Apple entitlement. |
| **Linux Application** | **Partial** | Daemon binary + systemd unit template | `packaging/linux/aperto-daemon.service`, `release.yml` | No `.deb`/AppImage package, no desktop launcher, no install/uninstall scripts. |
| **macOS Application** | **Partial** | Daemon binary + launchd plist template | `packaging/macos/dev.aperto.daemon.plist`, `release.yml` | No `.app` bundle or `.dmg`, no install/uninstall scripts, no Developer ID signing/notarization. |

## Security Gaps Discovered During Audit

1. **Commitment Lock weakening bypass in `crates/aperto-daemon/src/main.rs`:**
   - `is_weakening_locked_config()` checked `enabled`, `blocked_domains`, and `app_rules`, **but did NOT reject**:
     - Disabling `youtube.block_shorts`, `youtube.hide_home_feed`, `youtube.hide_recommendations`, `youtube.disable_autoplay`, or `youtube.block_gaming`
     - Disabling `instagram.block_reels`, `instagram.block_explore`, or `instagram.hide_suggested`
     - Increasing `allowance.daily_limit_minutes` or decreasing `allowance.used_minutes`
   - **Remediation:** Tighten `is_weakening_locked_config()` immediately and add unit tests.
2. **Missing safe `uninstall` command in daemon:**
   - Users have no single command to cleanly restore hosts entries and remove local state while respecting active Commitment Locks.
   - **Remediation:** Add `aperto-daemon uninstall` subcommand + platform uninstall scripts.
3. **IPC origin/local-process boundary (documented threat model limitation):**
   - Loopback HTTP (`127.0.0.1:47321`) enforces origin allowlist (`127.0.0.1`, `localhost`, `chrome-extension://`, `moz-extension://`, `tauri://`) and `Content-Type: application/json`, preventing browser CSRF. Any local unprivileged process on the same machine can still send loopback requests, though Commitment Lock prevents weakening active rules.
4. **Honest tamper-resistance boundary:**
   - A local Administrator / root user can always stop processes, edit `/etc/hosts`, or uninstall binaries. Aperto raises friction against impulsive bypass rather than claiming impossible OS-level invulnerability.

## Permanent Product Backlog & Traceability Matrix

Every original Aperto requirement is preserved below and tracked honestly across platforms.

| Req ID | Original Requirement | Platform Scope | Status | Test Evidence | Known Limitations / Remaining Work |
|---|---|---|---|---|---|
| **REQ-01** | Goals, resolutions, milestones, tasks & streaks | Core / Desktop / Android / iOS | Implemented (Core + Desktop), Planned (Mobile) | `packages/core/tests/core.test.ts` (7/7) | Mobile UI persistence & desktop first-run clean onboarding |
| **REQ-02** | Selective YouTube filtering (Shorts, Home, Recs, Autoplay, keywords) | Extension / Daemon / Mobile | Implemented (Extension + Core) | `apps/extension/tests/extension.test.mjs` (6/6) | iOS/Android native apps cannot inject DOM CSS; best-effort only |
| **REQ-03** | Selective Instagram filtering (Reels, Explore, Suggested, keep DMs) | Extension / Core | Implemented (Extension + Core) | `apps/extension/tests/extension.test.mjs` (6/6) | Native mobile app DOM hiding not supported by iOS sandbox |
| **REQ-04** | Whole-domain website blocking (hosts / VPN) | Daemon (Win/Linux/Mac) / Android / iOS | Implemented (Daemon + Android DNS loop) | `hosts::tests` (3/3), `DnsPacketFilterTest` | Private DNS/DoT bypasses UDP/53 on Android; iOS needs `FamilyControls` |
| **REQ-05** | Application & game process restrictions | Daemon (Win/Linux/Mac) / Android / iOS | Implemented (Daemon + Android UsageStats) | `process::tests` (2/2), `AndroidEnforcementPolicyTest` | Android overlay/notification fallback needs device test; iOS needs `ManagedSettings` |
| **REQ-06** | Offline scheduler & daily recreation allowance | Core / Daemon / Desktop / Mobile | Implemented (Core + Daemon) | `core.test.ts` + daemon API | Harden allowance cap under active Commitment Lock |
| **REQ-07** | Ed25519 Commitment Lock & single-use release tokens | Core / Daemon / CLI | Implemented & Verified | `core.test.ts` (Ed25519 replay/tamper/expiry) | Lock social-filter toggles & allowance cap in daemon |
| **REQ-08** | Local-first privacy & zero forced cloud telemetry | All | Implemented | Code audit + `apps/desktop` | Optional opt-in E2EE sync relay remains future work |
| **REQ-09** | Installable Windows desktop product (ARM64 + x64) | Windows 11 ARM64 / x64 | **In Progress** | Target: PR 2 | Build native launcher + NSIS installers + clean install/uninstall scripts |
| **REQ-10** | Complete installable Android application & APK | Android | **In Progress** | `android-policy-tests` + `android-apk-build` | Compose UI, `PolicyStore`, DNS sinkhole, `UsageStatsManager` monitor, pause overlay, & optional `AccessibilityService` built in CI; Ed25519 token parity & real-device test pending |
| **REQ-11** | Installable Linux packages (`.deb` + scripts + systemd) | Linux x64 | **In Progress** | Target: PR 4 | Build `.deb` package + desktop entry + install/uninstall scripts |
| **REQ-12** | Installable macOS bundle (`.app` / `.dmg` + launchd) | macOS ARM64 | **In Progress** | Target: PR 4 | Build `.app`/`.dmg` + scripts; notarization requires Apple Developer ID |
| **REQ-13** | Native iOS SwiftUI app + Screen Time integration | iOS | **In Progress (External Blocker)** | Target: PR 4 | SwiftUI app + `#if canImport(FamilyControls)`; Apple entitlement required |
| **REQ-14** | Browser extension distribution package | Chrome / Edge / Brave / Firefox | Implemented (MV3 ZIP) | `release.yml` artifact | Manual developer-mode install until Chrome Web Store listing |
| **REQ-15** | End-to-end 11-step user journey verification | Windows / Linux | **In Progress** | Target: PR 2 | Automated E2E test suite driving live `aperto-daemon` binary |
| **REQ-16** | Signed installers & auto-updates | Windows / macOS | **Blocked (External)** | N/A | Requires Authenticode & Apple Developer ID certificates |
| **REQ-17** | Optional E2EE cross-device sync relay | Cloud / All | Backlog | N/A | Not required for local-first v1.0 |
