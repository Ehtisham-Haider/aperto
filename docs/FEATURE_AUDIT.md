# Aperto — Independent Feature Audit

> Audited at commit `7850d8f` on **2026-12-28** (Windows 11 Pro ARM64, Node v22.23.4, pnpm 11.15.1).
> GitHub Actions CI run `52318867427` (`node-workspace` + `rust-core`) passed on `main`.

## Summary Matrix

| Category | Count | Items |
|---|---|---|
| 1. Fully implemented and tested | 2 | `@aperto/core` goal/task/habit/scheduler/allowance/website-categorization/sync logic; local CI pipeline |
| 2. Implemented but insufficiently tested | 2 | `@aperto/extension` MV3 scripts (only 1 file-existence test); `crates/aperto-core` (1 URL test) |
| 3. UI-only or mocked | 2 | `apps/desktop` (vanilla SPA backed only by `localStorage`, not wired to core or OS daemon); Commitment Lock release request button |
| 4. Partially implemented | 2 | Commitment Lock (`HMAC-SHA256` symmetric secret instead of asymmetric Ed25519); YouTube/Instagram filtering (no watch-page title/channel filtering or live storage listener) |
| 5. Not implemented | 5 | Native Windows enforcement daemon (hosts file + process monitor + IPC API); persistent database/file store; native messaging host; installers (ARM64/x64); Android/Linux/macOS/iOS native clients |
| 6. Technically restricted by OS | 2 | In-app Reels/Shorts hiding without browser extension (DOM access required); mobile iOS/Android in-app fine-grained filtering |

## Detailed Findings

### Security Findings to Fix Immediately
1. **Symmetric HMAC in Commitment Lock (`packages/core/src/commitment.ts`)**: Uses a shared `signingSecret`. If the secret is stored on the user's device, the user can self-sign release tokens. Must migrate to **Ed25519 asymmetric signatures** where the trusted contact holds the private key and the device stores only the trusted contact's public key.
2. **Unescaped `innerHTML` in MV3 extension (`content-youtube.js`, `content-instagram.js`, `content-sites.js`)**: Replace dynamic template interpolation with `textContent` / safe DOM APIs.
3. **Desktop UI honesty**: `apps/desktop` must clearly show whether it is connected to the live local enforcement daemon (`127.0.0.1`) or running in standalone preview mode, and must never simulate a release token approval.

### Enforcement Layer Distinction
- **DOM Hiding (MV3 Extension)**: YouTube Shorts shelves, Home Feed, Recommendations, Autoplay; Instagram Reels/Explore overlays.
- **Network / Hosts Filtering (Native Daemon)**: Whole-domain blocking (`tiktok.com`, `twitch.tv`, `netflix.com`, etc.) across all browsers and apps when elevated.
- **Application / Process Restrictions (Native Daemon)**: Detecting/terminating configured executables (e.g. `steam.exe`).
- **OS-Level Tamper Resistance (Planned Service/Installer)**: Windows Service with protected config permissions; future phases for macOS LaunchDaemon, Linux systemd, Android VpnService/Accessibility, iOS Screen Time.
