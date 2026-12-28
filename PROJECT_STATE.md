# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Release:** **v0.6.0** (published & live E2E verified on Windows 11 ARM64)
- **Published GitHub Releases:**
  - [v0.2.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.2.0) — 5 verified cross-platform artifacts (from run `52325081074`)
  - [v0.3.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.3.0) — 5 artifacts + `SHA256SUMS.txt` (automated run `52331098844`)
  - [v0.4.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.4.0) — 5 artifacts + `SHA256SUMS.txt` (automated run `52331678910`)
  - [v0.5.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.5.0) — 5 artifacts + `SHA256SUMS.txt` (automated run `52332592113`)
  - [v0.6.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.6.0) — 5 artifacts + `SHA256SUMS.txt` (automated run `52333634827`)
- **Host Environment:** Windows 11 Pro ARM64 (Build 26300), Node.js v22.23.4, pnpm 11.15.1, Python 3.13.1, JDK 17, Rust 1.101.0 (`%USERPROFILE%\.cargo\bin`), Git 2.56.1, GitHub CLI 2.108.0 (`Ehtisham-Haider`).
- **Live Native `v0.6.0` ARM64 Verification (passed):**
  - SHA-256 checksum verified against `SHA256SUMS.txt` (`58d3a95c...bf4`)
  - `GET /api/v1/health` (`version: 0.6.0`, `autoEnforceIntervalSecs: 30`)
  - `POST /api/v1/analytics/event` + `GET /api/v1/analytics` (per-platform & per-domain)
  - `GET /api/v1/config/export`
  - Cross-origin `POST` rejected with `403 Forbidden`
  - Commitment Lock overwrite rejected with `403 Forbidden`
  - Off-device `sign-release` CLI token applied cleanly via `POST /api/v1/commitment/release`
- **External / Future-Phase Items (v0.7.0+):**
  - Tauri 2 native installer packaging (NSIS/MSI ARM64 & x64) + code-signing certificates (Windows Authenticode, macOS notarization).
  - Android Gradle wrapper & CI job running `FocusPolicyEngineTest.kt`.
  - Apple `FamilyControls` entitlement for iOS.
  - GitHub Actions Node 24 action major upgrades.
  - Verify `contact@ehtishamhaider.dev` send-as alias before sending any personalized creator outreach emails.
