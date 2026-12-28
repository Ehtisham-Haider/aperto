# Next Session Resume Checkpoint

## Next Version: `v1.0.0` (Public Production Release) — Readiness Checklist
1. Obtain & configure Windows Authenticode and macOS Developer ID / notarization secrets in GitHub Actions.
2. Bundle `apps/desktop` + `aperto-daemon` into signed Tauri 2 installers (Windows ARM64/x64 NSIS/MSI, macOS DMG, Linux AppImage/DEB).
3. Request Apple `FamilyControls` entitlement for native iOS Screen Time shielding.
4. Add Android Gradle wrapper & Jetpack Compose shell around verified `FocusPolicyEngine.kt` + `ApertoVpnService.kt`.
5. Optionally deploy hosted E2EE sync relay (PostgreSQL + LWW/CRDT preserving local Commitment Lock restrictions).
6. Upgrade GitHub Actions steps (`checkout`, `setup-node`, `upload-artifact`, `download-artifact`, `setup-java`) to Node 24-native majors once GA.
7. Verify `contact@ehtishamhaider.dev` send-as alias before running any creator outreach campaign.
