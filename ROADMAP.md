# Aperto Roadmap

## Phase 1 — Research & Foundation (Complete / Bootstrapping)
- Market research, naming (`Aperto`), brand identity, monorepo, documentation, architecture diagrams, CI/CD.

## Phase 2 — First Functional Vertical Slice (Current)
- `@aperto/core` engine + unit tests (goals, policies, classifier, scheduler, Commitment Lock, adapters)
- `@aperto/extension` Manifest V3 browser extension (YouTube Shorts/Feed/Autoplay, Instagram Reels/Explore, website blocking)
- `@aperto/desktop` interactive workspace (Dashboard, Goals, Tasks, Social Filters, Websites, Apps, Schedule, Commitment Lock, Devices, Privacy, Settings)
- `@aperto/web` landing page with OS/architecture detection
- `crates/aperto-core` Rust crate foundation

## Phase 3 — Windows Native Completeness
- Tauri 2 native ARM64 & x64 builds with WebView2
- Windows native hosts-file / firewall / process restriction service
- Local SQLite persistence & encrypted key storage (DPAPI)
- Signed installers (NSIS/MSI) & auto-update channel

## Phase 4 — Android
- Kotlin + Jetpack Compose client (implemented; `app-debug.apk` built in CI)
- Local `VpnService` DNS filter (implemented with `DnsPacketFilter` + TUN loop + `DnsDiagnostics` Private DNS/DoT & upstream transparency + unit tests; physical device validation pending)
- `UsageStatsManager` app monitor + `BlockedOverlayActivity` (allowance-aware snooze & friendly app labels), optional YouTube/Instagram `AccessibilityService` + `AccessibilityDiagnostics` (3-state status, privacy-safe telemetry, per-surface breakdown, match kind), `BootReceiver` + `BootRecoveryPlanner` (reboot/update auto-resume with Commitment Lock override), `AnalyticsEngine` (persistent 90-day local focus analytics, 7d/14d/30d trend bars, formula-safe CSV export; CI-verified), pure-Kotlin Ed25519 Commitment Lock release-token verifier (with duration presets, self-lockout prevention, remaining-time status & expired-lock clearing), `ScheduleEngine` (daily allowance rollover, overnight schedule windows, inline editing with lock guard, CRUD UI, `isEffectivelyLocked()` parity, & live `resolveEffectiveEnforcement()` across VPN/App Monitor/Accessibility), `GoalsEngine` (categories, milestones, cadenced tasks, legacy migration, Markdown progress review share with 7d/30d local analytics), `PolicyBackupEngine` (domain/package normalization, cross-platform JSON backup/restore, SAF export/import, Commitment Lock weakening guard, `blockedDomains` preset catalog & paired app-domain sync), & common distracting app-rules preset catalog + live `isEffectivelyLocked()` service enforcement (implemented with unit tests; physical device validation pending)

## Phase 5 — Linux & macOS
- Linux: `/etc/hosts` + systemd helper + Wayland/X11 window monitor
- macOS: Network Extension / DNS proxy + LaunchDaemon helper

## Phase 6 — iOS
- SwiftUI + `FamilyControls` / `ManagedSettings` / `DeviceActivity` (entitlement-gated)

## Phase 7 — Advanced Intelligence & Sync
- Optional local ONNX/embedding content classifier
- End-to-end encrypted cross-device sync (PostgreSQL + offline-first CRDT/LWW)
- Accountability groups & smart weekly/monthly review exports (local weekly/monthly Markdown review export implemented in `@aperto/desktop`; accountability groups pending)
