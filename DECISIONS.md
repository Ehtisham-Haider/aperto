# Architectural & Product Decisions Log

| ID | Date | Decision | Rationale |
|---|---|---|---|
| D-001 | 2026-12-28 | Selected product name **Aperto** | Evaluated 30+ names. `Weir` (`getweir.app`), `Kanso` (Android launcher), `Waymark` (planner/AI middleware), and `Sluice` (API interceptor) had collisions. `Aperto` (Italian/Latin: *open / aperture*) has no competing focus/blocker app, is 6 letters, internationally pronounceable, and embodies selective digital openness. |
| D-002 | 2026-12-28 | Monorepo with pnpm workspaces + Cargo workspace | Keeps core, extension, desktop, web, docs, and Rust crate synchronized with atomic commits and zero premature microservices. |
| D-003 | 2026-12-28 | Dual-engine parity: `@aperto/core` (TypeScript) + `crates/aperto-core` (Rust) | Browser extension (MV3) runs native JS/TS with zero latency; desktop/native agent uses Rust (`crates/aperto-core`). On this ARM64 host where `rustc` is not pre-installed, `@aperto/core` enables immediate local execution and full unit test coverage while `crates/aperto-core` defines the native core crate compiled in CI / when rustup is installed. |
| D-004 | 2026-12-28 | Local-first privacy architecture | All goals, policies, schedules, and browsing classifications stay local by default. Optional cloud sync never removes active restrictions if offline or unreachable. No covert telemetry or external AI calls without explicit opt-in. |
| D-005 | 2026-12-28 | ~~Ed25519/HMAC~~ → **Ed25519 asymmetric** signed single-use release tokens for Commitment Lock | Superseded by D-007. |
| D-006 | 2026-12-28 | Independent platform adapters | YouTube, Instagram, TikTok, Reddit, X, Facebook each have isolated adapter modules so upstream DOM/API changes cannot break unrelated filters or the core engine. |
| D-007 | 2026-12-28 | Replaced symmetric HMAC-SHA256 with **Ed25519 asymmetric signatures** in Commitment Lock | A client-side HMAC secret lets a locked device forge its own release tokens. Ed25519 keeps the private key off-device with the trusted contact; the device stores only the public key. Implemented with native `node:crypto` (zero external deps). |
