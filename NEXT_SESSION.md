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
7. **Desktop Live Daemon Verification & Policy Import Validation:** Goals/milestones/tasks CRUD, structured `appRules` management, Social Filters YouTube/Instagram allowlist/blocklist editing, and full Schedule Windows CRUD (`scheduleWindows[]` + editable daily reset time) are implemented and unit-tested (`apps/desktop/tests/desktop.test.mjs`, 6/6), and `is_weakening_locked_config()` now blocks weakening social allowlists/blocklists and active focus schedule windows under an active Commitment Lock (unit + E2E tested in CI). Next desktop step: harden the Settings/Privacy backup import flow (`importConfigInput`) to validate schema structure before applying offline, add an inline schedule-window edit form (name/days/time range in addition to mode/toggle/remove), and verify end-to-end with a live `aperto-desktop` + `aperto-daemon` session on a machine with a compiled binary.
