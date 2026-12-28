# Next Session Resume Checkpoint

## Exact Next Actions
1. Review `PROJECT_STATE.md`, `TASKS.md`, `docs/FEATURE_AUDIT.md`, and `gh pr list`.
2. Merge PR #2 (`feature/extension-daemon-ui-and-dom-tests`) once CI is green.
3. Continue Priority 2–5 items:
   - Install MSVC ARM64 Build Tools component on host so `aperto-daemon.exe` links natively for ARM64 (`aarch64-pc-windows-msvc`).
   - Add Windows ARM64 cross-compile / native runner job to `.github/workflows/release.yml`.
   - Load `apps/extension/dist` in Chrome/Edge and verify against live YouTube/Instagram pages.
   - Add unit tests for `apps/android/app/src/main/java/dev/aperto/FocusPolicyEngine.kt` and complete Gradle scaffolding.
   - Verify send-as alias `contact@ehtishamhaider.dev` before sending any personalized creator outreach emails.
