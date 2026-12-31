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
   - Hardened `is_weakening_locked_config()` preventing disabling YouTube/Instagram flags, increasing daily allowance, resetting used minutes, removing blocked YouTube channels/keywords or Instagram accounts, adding new allowlisted YouTube channels/keywords or Instagram accounts, removing blocked app rules or dropping process identifiers from a blocked app rule, or disabling/removing/downgrading active non-recreation `scheduleWindows` to `recreation` while locked.
   - Safe `aperto-daemon uninstall [--restore-hosts] [--purge-config] [--dry-run]` respecting active Commitment Locks.
2. **Native Desktop Application Shell (`crates/aperto-desktop`)**
   - Zero-dependency Rust executable embedding `apps/desktop/{index.html,styles.css,app.js}`.
   - Auto-starts/supervises `aperto-daemon`, serves UI over loopback (`127.0.0.1:47322`), opens native frameless app window (`--app=`) with isolated profile.
   - Clean first-run state (no fabricated active Commitment Lock or streak).
   - Hardened XSS escaping across all views (`goals`, `tasks`, `social`, `websites`, `commitment`), fixed daemon sync (`hideSuggestedPosts` ↔ `hideSuggested`, `saveLocalOnly()` during hydration, preserving `appRules`/`scheduleWindows`/`commitment`/`analytics`, surfacing 403 sync rejections), and added real Ed25519 Commitment Lock activation form (`POST /api/v1/commitment/activate`).
   - Added full Goals/Milestones/Tasks CRUD (delete goal, add/remove milestone, goal-linked task creation, delete task) and structured `appRules` management (add/toggle block-or-allow/remove with legacy `blockedApps` migration and daemon sync respecting Commitment Lock rejections).
   - Added interactive, XSS-escaped Social Filters allowlist/blocklist management (`youtube.{allowedChannels,blockedChannels,allowedKeywords,blockedKeywords}`, `instagram.{allowedAccounts,blockedAccounts}`) with normalization, deduplication, and daemon round-trip sync.
   - Added full Schedule Windows CRUD (`scheduleWindows[]` add/toggle/mode-edit/inline full-edit/remove with days-of-week, start/end time, all-day toggle, and editable daily reset time `resetHour`/`resetMinute`) synced directly to `aperto-daemon`.
   - Hardened the Settings/Privacy backup import flow (`importConfigInput`) with strict schema validation (`validateImportedConfig`), offline daemon-export translation (`applyImportedConfigOffline` handling both daemon and desktop schemas), active Commitment Lock overwrite protection, and escaped `backupNotice` feedback across renders.
   - Added structured app-rule inline editing (`editingAppRuleId`, `updateAppRule`, `syncLegacyBlockedApps`, XSS-escaped inline edit form for name/identifiers/category/decision) synced to `aperto-daemon`.
   - Normalized online backup imports (`buildDaemonPayloadFromImport` via shared `normalizeImportedState`) so both desktop-format and daemon-format policy JSON backups translate cleanly to the daemon schema while preserving `commitment` and `analytics`. Added loopback HTTP integration test (`apps/desktop/tests/daemon-integration.test.mjs`) verifying `/health`, `/config`, `/analytics`, `/commitment/activate`, `403` rollback (state + `localStorage`), `/commitment/release`, and connected backup import.
   - Expanded Dashboard **Local Focus Analytics** (`buildDailyAnalyticsSeries`, `buildSortedBreakdown`, `buildAnalyticsCsv`, `sanitizeCsvCell`, `refreshAnalytics`, `renderAnalyticsCard`) with 7d/14d `dailyCounts` trend chart (zero-day gap filling, range total, daily average, peak day), proportional platform/domain breakdown bars with percentages, on-demand Refresh, formula-injection-safe CSV export, XSS escaping, and honest empty state.
   - Added **Weekly / Monthly Goal Progress Review Export** (`buildGoalProgressReview`, `formatGoalReviewMarkdown`, `goalsNotice`) on the Goals & Resolutions view (live summary cards + `.md` report download integrating milestones, linked tasks by cadence, allowance, Commitment Lock state, and 7d/30d daemon analytics via expanded `buildDailyAnalyticsSeries` 30-day window) and **Interactive Local Media Scan History & Filtering** (`recordMediaScan`, `filterMediaScanFiles`, `renderMediaScanCard`, extension pills, filename search, size/name sorting, deduplicated 5-scan history with quick re-view/clear, and full XSS escaping). Verified by `pnpm test` (`@aperto/desktop` 13/13, `@aperto/core` 7/7).
   - Hardened **Browser Extension (`@aperto/extension`, MV3)**: added `Commitment Lock` enforcement in `popup.js` disabling active toggles (including `ytBlockSite`, `igBlockSite`, and `igSuggested`) and preventing programmatic weakening (`true` → `false`) while still allowing users to tighten protections; exposed `ytBlockSite`/`igBlockSite` (`blockEntireSite`), `igSuggested` toggle, synced daemon schedule mode/allowance strip, **daemon connection diagnostics** (`syncMeta` with last-synced timestamp, offline fallback, and sync-failure feedback), and **Blocked Websites (`blockedDomains`) quick-add/list view** (safe DOM rendering, URL/wildcard normalization, validation, deduplication, and Commitment-Lock-guarded removal while permitting additions) in `popup.html`/`popup.js`; implemented Instagram `blockedAccounts` profile blocking and `hideSuggested`/`hideSuggestedPosts`/Reels/Explore CSS filtering in `content-instagram.js` while protecting reserved routes (`/direct/inbox/`, `/stories/`); hardened YouTube watch-page filtering in `content-youtube.js` (`normalizeChannel`, `extractChannelHandle`, `@handle` + display name matching for `blockedChannels`/`allowedChannels`, `blockedKeywords`, and explicit `allowedKeywords` handling without over-blocking neutral videos); enforced daemon-synced `blockEntireSite` across both `content-youtube.js` and `content-instagram.js` (hiding bypass links when full-site blocked); hardened `content-sites.js` with `normalizeDomainRule`/`isDomainBlocked` dot-boundary matching, reversible full-screen overlay (`aperto-site-overlay`), duplicate-telemetry guard, and live `chrome.storage.onChanged` updates; refactored `background.js` daemon fetches to use `fetchWithTimeout` (`AbortController`), `mergeStringList` normalization, `hideSuggestedPosts` ↔ `hideSuggested` field parity, explicit `blockEntireSite` boolean sync, and calendar-day rollover (`blockedDate`) for `blockedTodayCount`. Verified by `apps/extension/tests/extension.test.mjs` and loopback HTTP integration test `apps/extension/tests/daemon-integration.test.mjs` (15/15).
3. **Windows Packaging (`packaging/windows/`)**
   - NSIS installer (`aperto.nsi`) generating `Aperto-Setup-windows-x64.exe` and `Aperto-Setup-windows-arm64.exe`.
   - `install.ps1` / `uninstall.ps1` with upgrade backup (`Aperto.bak`), Start Menu/Desktop shortcuts, Scheduled Task auto-start, and Commitment-Lock-aware uninstall.
4. **Android Native App (`apps/android/`)**
   - Full Gradle Kotlin DSL project + Jetpack Compose Material 3 UI (`MainActivity.kt`), persistent `PolicyStore.kt`, foreground `ApertoVpnService.kt` with notification channel & VPN permission flow.
   - Pure Kotlin IPv4/UDP/DNS packet parser & sinkhole builder (`DnsPacketFilter.kt`) wired into `ApertoVpnService`'s TUN loop routing `10.89.0.2/32`: blocks configured domains locally (`0.0.0.0` for A, `::` for AAAA, `NODATA` for other qtypes), forwards allowed queries via `protect()` UDP sockets to active network DNS servers (fallback `1.1.1.1`/`8.8.8.8`), and exposes live blocked/allowed counters on the Dashboard.
   - Foreground `UsageStatsManager` app blocker (`AppBlockMonitorService.kt`), full-screen Compose pause screen (`BlockedOverlayActivity.kt`, snooze disabled under Commitment Lock, high-priority notification fallback when overlay permission is absent), and optional YouTube/Instagram-scoped `ApertoAccessibilityService.kt` (`res/xml/accessibility_service_config.xml`) backed by pure Kotlin `AndroidEnforcementPolicy.kt` (explicitly protecting regular YouTube watch pages, Instagram Stories, and DMs).
   - Pure Kotlin RFC 8032 Ed25519 Commitment Lock verifier (`CommitmentLockVerifier.kt`) wired into `PolicyStore.kt` & `CommitmentLockScreen` (`MainActivity.kt`) with zero external crypto dependencies: validates 32-byte public keys, parses JSON release tokens, verifies Ed25519 signatures (cross-platform parity with `@aperto/core` & `crates/aperto-core`), enforces expiry & single-use nonce replay protection, and supports temporary vs permanent/emergency releases.
   - Automated `android-policy-tests` (`FocusPolicyEngineTest`, `DnsPacketFilterTest`, `AndroidEnforcementPolicyTest`, `CommitmentLockVerifierTest`) and `android-apk-build` CI jobs compiling `app-debug.apk`.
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
- **Android on-device verification & upstream layout sensitivity** (DNS sinkhole loop, `UsageStatsManager` app monitor, `BlockedOverlayActivity`, and optional `AccessibilityService` are implemented and JVM/APK CI-verified; still require physical Android device/emulator validation, and Private DNS/DoT + browser DoH can bypass UDP port 53).
- **Optional hosted E2EE sync relay** (local-first product works without it).
