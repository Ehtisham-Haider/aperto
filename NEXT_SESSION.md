# Next Session Resume Checkpoint

## Next Version: `v0.7.0` — Planned Scope
1. **Android Gradle Wrapper & CI Test Job**: Add Gradle/Kotlin test execution in `.github/workflows/ci.yml` so `FocusPolicyEngineTest.kt` runs automatically on every PR.
2. **GitHub Actions Node 24 Upgrade**: Upgrade `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, and `actions/download-artifact` to Node 24-native versions to eliminate deprecation annotations.
3. **Tauri 2 Desktop Packaging (Windows ARM64/x64)**: Wire `apps/desktop` into a signed Tauri 2 shell bundling `aperto-daemon`.
4. **End-to-End Encrypted Sync Design**: Implement optional opt-in E2EE config sync (offline-first CRDT/LWW preserving local Commitment Lock restrictions).
5. **External Items (need user secrets/entitlements)**: Windows Authenticode / macOS notarization certs, Apple `FamilyControls` entitlement, and verifying `contact@ehtishamhaider.dev` before any creator outreach.
