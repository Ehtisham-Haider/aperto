# Testing Strategy & Development Guide

## Running Tests Locally
```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

## Coverage Focus
- **Unit & Integration (`@aperto/core`):**
  - Goal progress, streak edge cases (today, yesterday, broken), weekly review summaries
  - YouTube Shorts, Home Feed, gaming, entertainment vs programming tutorial filtering
  - Instagram Reels & Explore blocking while preserving DMs
  - Website categorization & wildcard domain matching
  - Daily recreation allowance exhaustion, configurable reset time, overnight wrapping windows
  - Commitment Lock: invalid signature rejection, expiry rejection, single-use temporary release, replay attack blocking
  - Offline sync conflict resolution preserving active local Commitment Lock
- **Extension Validation (`@aperto/extension`):** MV3 manifest integrity and script presence.
- **Rust Core (`crates/aperto-core`):** Run `cargo test` in CI or locally after installing `rustup`.
