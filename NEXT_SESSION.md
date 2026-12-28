# Next Session Resume Checkpoint

## Next Version: `v0.5.0` — Planned Scope
1. **Desktop XSS Hardening (`apps/desktop/app.js`)**: Add `escapeHtml()` utility for all user-supplied / daemon-returned strings interpolated into HTML (goals, domains, apps, scan output, audit logs).
2. **Per-Platform & Top Blocked Domains Dashboard Card**: Render live analytics breakdown from `GET /api/v1/analytics` on the desktop Dashboard.
3. **Health Metadata Parity**: Include `autoEnforceIntervalSecs` in `GET /api/v1/health` and show auto-enforce status badge in `apps/desktop`.
4. **Upgrade GitHub Actions to Node 24-compatible versions** (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `actions/download-artifact`) to eliminate Node 20 deprecation warnings.
5. **Android Gradle Wrapper & CI check**: Add Kotlin/JUnit CI job or Gradle wrapper setup so `FocusPolicyEngineTest.kt` runs automatically in CI.
6. **Persistent Sync & Export**: Add local JSON config export/import with Commitment Lock tamper validation in `apps/desktop` and `aperto-daemon`.
