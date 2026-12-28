# Technical Architecture

Aperto uses a **modular monorepo** combining a shared TypeScript core (`@aperto/core`), a Rust core crate (`crates/aperto-core`), a Manifest V3 browser extension (`@aperto/extension`), a desktop UI (`@aperto/desktop`, Tauri 2-ready), and a public landing page (`@aperto/web`).

## System Layers
1. **Domain & Policy Engine (`@aperto/core` & `crates/aperto-core`):** Pure, deterministic, offline-first modules for goals, policies, local content classification, website categorization, scheduling, Commitment Lock cryptography, and sync conflict resolution.
2. **Browser Enforcement (`@aperto/extension`):** Manifest V3 content scripts & background worker enforcing granular YouTube, Instagram, and website rules in Chrome, Edge, and Firefox.
3. **Desktop Interface (`@aperto/desktop`):** Swiss/Nordic UI exposing all goal, filter, schedule, and Commitment Lock workflows; designed to wrap natively in Tauri 2 + WebView2 once the Rust ARM64/x64 build pipeline runs.
4. **OS-Native Enforcement (Phases 3–6):**
   - **Windows x64/ARM64:** Hosts-file + Windows Firewall/WFP + process monitoring helper.
   - **Linux:** `/etc/hosts` + systemd service + Wayland/X11 active window watcher.
   - **macOS:** Network Extension / DNS proxy + LaunchDaemon.
   - **Android:** `UsageStatsManager`, `AccessibilityService`, local `VpnService` DNS filter.
   - **iOS:** `FamilyControls` / `ManagedSettings` / `DeviceActivity` (entitlement-gated).

See editable diagrams in [diagrams/architecture.mmd](diagrams/architecture.mmd) and [diagrams/commitment-lock.mmd](diagrams/commitment-lock.mmd).
