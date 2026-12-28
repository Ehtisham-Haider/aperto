# Next Session Resume Checkpoint

## Exact Next Actions (Phase 4+ / Public Release)
1. Tag `v0.2.0` (`git tag v0.2.0 && git push origin v0.2.0`) to trigger automated release artifacts.
2. Add code-signing secrets for Windows Authenticode & macOS notarization when available.
3. Optional local dev convenience: install MSVC C++ ARM64 Build Tools component in Visual Studio Installer so `cargo test` links locally on Windows 11 ARM64 without needing CI.
4. Load `apps/extension/dist` in Chrome/Edge against live YouTube/Instagram sessions for manual visual QA.
5. Complete Gradle wrapper setup & Play Store packaging for `apps/android` and request Apple `FamilyControls` entitlement for `apps/ios`.
6. Verify send-as alias `contact@ehtishamhaider.dev` before running any creator outreach campaign.
