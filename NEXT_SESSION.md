# Next Session Resume Checkpoint

## Next Engineering Milestone (Post-Audit)
1. **Verify Release Artifacts:** Confirm a full tag/release workflow builds and attaches:
   - `Aperto-Setup-windows-x64.exe` & `Aperto-Setup-windows-arm64.exe`
   - `aperto_<ver>_amd64.deb`
   - `Aperto-<ver>-macos-arm64.dmg`
   - `aperto-extension-mv3.zip`
   - `SHA256SUMS.txt`
   (and `app-debug.apk` from Android CI).
2. **Android Real-Device Enforcement Validation:** DNS sinkhole loop (`DnsPacketFilter.kt` + `ApertoVpnService.kt`), `UsageStatsManager` app blocker (`AppBlockMonitorService.kt`), pause overlay (`BlockedOverlayActivity.kt`), optional YouTube/Instagram `ApertoAccessibilityService.kt`, and pure-Kotlin Ed25519 Commitment Lock release-token verification (`CommitmentLockVerifier.kt` + `PolicyStore.kt` + `CommitmentLockScreen`) are implemented and CI-tested. Next Android step: validate VPN DNS sinkhole, Usage Access + overlay/notification fallback, YouTube/Instagram accessibility view IDs, and Commitment Lock token release flow on an Android Emulator & physical phone.
3. **Code Signing:** Obtain & configure Windows Authenticode and macOS Developer ID / notarization secrets in GitHub Actions.
4. **iOS Entitlement:** Submit Apple's `FamilyControls` entitlement request, attach an Xcode project, and validate on a physical iPhone/iPad.
5. **Clean-Environment Install Testing:** Test Windows ARM64/x64 installers, upgrades, rollback from `.bak`, and safe uninstall on clean VMs/devices.
6. **Optional E2EE Sync Relay:** Deploy opt-in self-hostable sync server preserving local Commitment Lock rules.
7. **Desktop Live Daemon Verification & Extension Enforcement Parity:** Goals/milestones/tasks CRUD, structured `appRules` management with inline editing, Social Filters allowlist/blocklist editing, full Schedule Windows CRUD with inline editing, validated Policy JSON backup import (both offline and online via `buildDaemonPayloadFromImport`), the loopback HTTP integration test (`apps/desktop/tests/daemon-integration.test.mjs`), expanded Dashboard **Local Focus Analytics** (7d/14d trend chart, breakdown bars, Refresh, formula-safe CSV export), **Weekly/Monthly Goal Progress Review Export** (`.md` download with 7d/30d analytics summary), and **Interactive Local Media Scan History & Filtering** (extension pills, filename filter, sorting, 5-scan history) are implemented and verified (`@aperto/desktop` 13/13). **Browser Extension (`@aperto/extension`)** now enforces Commitment Lock on all active popup toggles (including `hideSuggested`), displays synced schedule mode/allowance, enforces Instagram `blockedAccounts` & `hideSuggested` CSS while leaving Stories/DMs open, and resets `blockedTodayCount` on calendar day rollover (`@aperto/extension` 9/9). Next step: add YouTube `allowedKeywords` / `blockedAccounts` & extension-to-daemon loopback integration tests (or run live `aperto-desktop` + `aperto-daemon` end-to-end verification on a machine with compiled Rust binaries, or advance Android/iOS physical device validation once hardware is available).
