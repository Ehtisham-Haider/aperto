# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Latest Tag:** `v0.9.0` (no artificial version bump performed during production-readiness transformation)
- **Production Readiness Audit:** [`docs/PRODUCTION_READINESS_AUDIT.md`](docs/PRODUCTION_READINESS_AUDIT.md)
- **Security Audit Report:** [`docs/SECURITY_AUDIT_REPORT.md`](docs/SECURITY_AUDIT_REPORT.md)

## Implemented & Verified Deliverables

1. **Core Engine & Daemon (`packages/core`, `crates/aperto-core`, `crates/aperto-daemon`)**
   - Selective YouTube/Instagram filtering, website categorization, offline scheduler & daily recreation allowance, Ed25519 Commitment Lock with single-use replay-protected release tokens.
   - Hardened `is_weakening_locked_config()` preventing disabling YouTube/Instagram flags, increasing daily allowance, or resetting used minutes while locked.
   - Safe `aperto-daemon uninstall [--restore-hosts] [--purge-config] [--dry-run]` respecting active Commitment Locks.
2. **Native Desktop Application Shell (`crates/aperto-desktop`)**
   - Zero-dependency Rust executable embedding `apps/desktop/{index.html,styles.css,app.js}`.
   - Auto-starts/supervises `aperto-daemon`, serves UI over loopback (`127.0.0.1:47322`), opens native frameless app window (`--app=`) with isolated profile.
   - Clean first-run state (no fabricated active Commitment Lock or streak).
   - Hardened XSS escaping across all views (`goals`, `social`, `websites`, `commitment`), fixed daemon sync (`hideSuggestedPosts` ↔ `hideSuggested`, `saveLocalOnly()` during hydration, preserving `appRules`/`scheduleWindows`/`commitment`/`analytics`, surfacing 403 sync rejections), and added real Ed25519 Commitment Lock activation form (`POST /api/v1/commitment/activate`). Verified by `apps/desktop/tests/desktop.test.mjs` (3/3).
3. **Windows Packaging (`packaging/windows/`)**
   - NSIS installer (`aperto.nsi`) generating `Aperto-Setup-windows-x64.exe` and `Aperto-Setup-windows-arm64.exe`.
   - `install.ps1` / `uninstall.ps1` with upgrade backup (`Aperto.bak`), Start Menu/Desktop shortcuts, Scheduled Task auto-start, and Commitment-Lock-aware uninstall.
4. **Android Native App (`apps/android/`)**
   - Full Gradle Kotlin DSL project + Jetpack Compose Material 3 UI (`MainActivity.kt`), persistent `PolicyStore.kt`, foreground `ApertoVpnService.kt` with notification channel & VPN permission flow.
   - Pure Kotlin IPv4/UDP/DNS packet parser & sinkhole builder (`DnsPacketFilter.kt`) wired into `ApertoVpnService`'s TUN loop routing `10.89.0.2/32`: blocks configured domains locally (`0.0.0.0` for A, `::` for AAAA, `NODATA` for other qtypes), forwards allowed queries via `protect()` UDP sockets to active network DNS servers (fallback `1.1.1.1`/`8.8.8.8`), and exposes live blocked/allowed counters on the Dashboard.
   - Automated `android-policy-tests` (`FocusPolicyEngineTest` + `DnsPacketFilterTest`) and `android-apk-build` CI jobs compiling `app-debug.apk`.
5. **Linux & macOS Packaging (`packaging/linux/`, `packaging/macos/`)**
   - Linux `.deb` package builder (`build-deb.sh`), `aperto.desktop`, `install.sh`, `uninstall.sh`, systemd unit.
   - macOS `.app`/`.dmg` builder (`build-app.sh`), `Info.plist`, `uninstall.sh`, launchd plist.
6. **iOS SwiftUI App Foundation (`apps/ios/`)**
   - SwiftUI app (`ApertoApp.swift`, `ContentView.swift`, `ScreenTimeManager.swift` with `#if canImport(FamilyControls)` guards) and honest `ENTITLEMENTS.md`.
7. **Automated E2E Journey Test (`tests/e2e/user-journey.mjs`)**
   - Runs 9 end-to-end checks against a live `aperto-daemon` binary on both Ubuntu and Windows in CI.

## External Blockers (Honest Remaining Items)

- **Windows Authenticode & macOS Developer ID / notarization certificates** (required for warning-free OS trust).
- **Apple `com.apple.developer.family-controls` entitlement** (required for native iOS Screen Time shielding and App Store distribution).
- **Physical mobile device & emulator validation** (no Android emulator/device or iOS device connected in this build environment).
- **Android `UsageStatsManager` foreground-app blocking overlay & optional `AccessibilityService`** (next Android engineering milestone; DNS sinkhole loop is now implemented and JVM unit-tested in CI, though Private DNS/DoT and browser DoH can bypass UDP port 53).
- **Optional hosted E2EE sync relay** (local-first product works without it).
