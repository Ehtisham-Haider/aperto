# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Release:** **v0.9.0** (pre-1.0 milestone, full 5-platform CI parity)
- **Published GitHub Releases:**
  - [v0.2.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.2.0) — 5 cross-platform artifacts (run `52325081074`)
  - [v0.3.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.3.0) — Security hardening, analytics IPC, hosts IPC, automated releases + `SHA256SUMS.txt`
  - [v0.4.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.4.0) — Auto-enforce loop, per-platform analytics, schedule sync, mobile URL parity
  - [v0.5.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.5.0) — Desktop XSS hardening, analytics breakdown UI, `autoEnforceIntervalSecs` health metadata
  - [v0.6.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.6.0) — Local config export/import, domain validation, privacy status accuracy, **live ARM64 E2E verified**
  - [v0.7.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.7.0) — Android Kotlin CI job (JUnit 4), read-only local media scanner IPC (`POST /api/v1/media/scan`)
  - [v0.8.0](https://github.com/Ehtisham-Haider/aperto/releases/tag/v0.8.0) — Desktop Local Media Scanner UI, iOS Swift CI job (`macos-latest`)
  - `v0.9.0` — Pre-1.0 documentation, roadmap, and task state synchronization
- **Automated CI Matrix (5 Platforms):**
  - `node-workspace` (TypeScript core + MV3 extension + Desktop + Web)
  - `rust-workspace (ubuntu-latest)` & `rust-workspace (windows-latest)`
  - `android-policy-tests` (Kotlin 2.0.21 + JUnit 4)
  - `ios-policy-tests` (Swift on `macos-latest`)
- **External Blockers for `v1.0.0` Public Launch:**
  - Windows Authenticode & macOS notarization code-signing certificates for signed NSIS/MSI/DMG installers
  - Apple `FamilyControls` / `ManagedSettings` entitlement for native iOS system shields
  - Optional hosted backend for opt-in end-to-end encrypted cross-device sync
  - Verifying `contact@ehtishamhaider.dev` send-as alias before any creator outreach
