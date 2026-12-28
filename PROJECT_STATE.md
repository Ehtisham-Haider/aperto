# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Release:** **v0.4.0** (PR #9 merged to `main`, release workflow `52331678910` running)
- **Published GitHub Releases:**
  - [v0.2.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.2.0) — 5 verified cross-platform artifacts (from run `52325081074`)
  - [v0.3.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.3.0) — 5 cross-platform artifacts + `SHA256SUMS.txt` (automated via `release.yml` run `52331098844`)
  - `v0.4.0` — tagged on `9bff43e` (PR #9), automated release pipeline triggered
- **Host Environment:** Windows 11 Pro ARM64 (Build 26300), Node.js v22.23.4, pnpm 11.15.1, Python 3.13.1, JDK 17, Rust 1.101.0 (`%USERPROFILE%\.cargo\bin`), Git 2.56.1, GitHub CLI 2.108.0 (`Ehtisham-Haider`).
- **Completed & Verified:**
  - **v0.2.0**: Ed25519 asymmetric Commitment Lock, native Rust daemon (`aperto-daemon`), hardened MV3 extension, desktop daemon wiring, Android/iOS foundations, live Windows ARM64 E2E.
  - **v0.3.0 (PR #8)**:
    - Fixed Commitment Lock overwrite bypass (`POST /api/v1/commitment/activate` returns `403` when locked).
    - Hardened `PUT /api/v1/config` (cannot disable enforcement, drop blocked domains/app rules, or reset analytics while locked).
    - Exact host-boundary `Origin` allowlist + JSON `Content-Type` CSRF checks on mutating `POST`/`PUT` endpoints.
    - Hosts domain injection protection (`is_valid_block_domain` rejects `localhost`, IP literals, comments, newline injection).
    - Added `POST /api/v1/hosts/apply`, `POST /api/v1/hosts/restore` (locked when Commitment Lock active), `GET /api/v1/analytics`, `POST /api/v1/analytics/event`, and CLI `sign-release` / `verify-release`.
    - Upgraded `.github/workflows/release.yml` to generate `SHA256SUMS.txt` and auto-publish GitHub Releases on `v*` tag push.
    - Synced all workspace, package, Cargo, and manifest versions consistently.
  - **v0.4.0 (PR #9)**:
    - Opt-in `--auto-enforce-secs <N>` background process enforcement loop in `aperto-daemon serve`.
    - Per-platform & per-domain metadata in MV3 extension block events (`youtube`, `instagram`, `website`).
    - `yt-navigate-finish` SPA listener in `content-youtube.js`.
    - Schedule-aware extension sync (`/api/v1/schedule`).
    - Desktop **Apply Hosts** and **Restore Hosts** buttons with honest admin/lock feedback.
    - Android (`FocusPolicyEngine.kt` + unit tests) and iOS (`FocusPolicy.swift`) URL evaluation parity for Shorts/Reels/Explore.
- **External / Future-Phase Items:**
  - Code-signing certificates (Windows Authenticode, macOS notarization) & Apple `FamilyControls` entitlement for iOS.
  - Local MSVC ARM64 `link.exe` component (if compiling Rust locally without GitHub Actions).
  - Verify `contact@ehtishamhaider.dev` send-as alias before sending any personalized creator outreach emails.
