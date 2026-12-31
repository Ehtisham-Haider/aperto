# Prioritized Task Queue

| Priority | ID | Task | Status | Notes |
|---|---|---|---|---|
| P0 | T-001 | Complete documentation suite (`docs/` + root governance files) | done | Includes `docs/FEATURE_AUDIT.md` |
| P0 | T-002 | Implement `@aperto/core` + comprehensive unit tests | done | Upgraded Commitment Lock to Ed25519 asymmetric signatures |
| P0 | T-003 | Implement & harden `@aperto/extension` (Manifest V3) | done | Safe DOM APIs, YouTube watch-page `@handle`/`allowedKeywords` filtering, Instagram `blockedAccounts`/`hideSuggested` + `hideSuggestedPosts` parity, `blockEntireSite` parity + popup toggles on YouTube & Instagram, `content-sites.js` domain normalization + reversible overlay + live `storage.onChanged` + `reddit.com`/`x.com`/`twitter.com` manifest match parity, popup **Blocked Websites (`blockedDomains`) quick-add/list view**, **daemon sync diagnostics**, **daily allowance consume controls (`+5m`/`+15m`)**, MV3 **Options Page (`options.html`/`options.js`)** managing all 6 YouTube/Instagram filter lists + `blockedDomains` + **configurable loopback daemon endpoint & `/api/v1/health` diagnostics** + **Policy JSON Export/Import parity**, & **bidirectional extension→daemon policy push (`PUT /api/v1/policy` + `APERTO_PUSH_POLICY`)** with `403` Commitment Lock rollback & offline-first preservation, unit + loopback HTTP integration tests (25/25) |
| P0 | T-004 | Implement `@aperto/desktop` interactive application | done | Wired to `aperto-daemon` loopback API; XSS hardened, daemon sync fixed, Commitment Lock activation form, Goals/Milestones/Tasks CRUD, weekly/monthly goal progress review `.md` export, structured `appRules` management with inline editing, Social Filters allowlist/blocklist editing, Schedule Windows CRUD with inline editing, validated Policy JSON backup import (online & offline normalization), Dashboard 7d/14d analytics trend chart + proportional breakdowns + safe CSV export, interactive local media-scan history/filtering & unit + loopback HTTP integration tests (13/13) added |
| P0 | T-005 | Implement `@aperto/web` landing page with OS/arch detection | done | Live in repo |
| P1 | T-006 | Expand `crates/aperto-core` Rust crate + Ed25519 + Cargo tests | done | Full domain parity + atomic JSON store |
| P1 | T-007 | Configure GitHub Actions CI (Node + Rust Ubuntu/Windows) | done | Push & PR matrix |
| P1 | T-008 | Create marketing assets, New Year 2027 campaign, outreach CSV | done | No fabricated contacts/stats |
| P1 | T-009 | Install Rust toolchain on ARM64 host & build `crates/aperto-daemon` | done | Daemon implemented; native ARM64 `link.exe` component needed for local link |
| P2 | T-010 | Windows native enforcement daemon (hosts file + process policy + IPC) | done | `crates/aperto-daemon` complete with dry-run & real modes |
| P2 | T-011 | Release automation workflow (Windows ARM64/x64, Linux, macOS, extension zip) | done | Verified run `52325081074` + live ARM64 E2E |
| P2 | T-012 | Android Kotlin client (UsageStats + Accessibility + VpnService) | in_progress | Compose UI, `PolicyStore`, `DnsPacketFilter` TUN DNS loop, `AppBlockMonitorService` + `BlockedOverlayActivity`, optional YouTube/Instagram `ApertoAccessibilityService`, & pure-Kotlin Ed25519 `CommitmentLockVerifier` implemented & CI-verified; physical device validation remaining |
| P2 | T-013 | Linux systemd & macOS LaunchDaemon native service configs | done | `packaging/linux/` & `packaging/macos/` |
| P3 | T-014 | iOS Screen Time foundation (Swift core + honest README) | done | Entitlement-gated `FamilyControls` documented |
