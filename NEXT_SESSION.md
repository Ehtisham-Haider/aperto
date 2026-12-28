# Next Session Resume Checkpoint

## Exact Next Actions
1. Review `PROJECT_STATE.md`, `docs/FEATURE_AUDIT.md`, `TASKS.md`, and `gh pr list`.
2. Confirm GitHub Actions CI (`node-workspace` + `rust-workspace` on Ubuntu & Windows) is green for the `feature/ed25519-and-audit` PR.
3. Continue Priority 2 & 3 items in `TASKS.md`:
   - Install MSVC ARM64 Build Tools component (or cross-compile `x86_64-pc-windows-msvc`) to run `aperto-daemon` binary locally on Windows 11 ARM64.
   - Add automated Windows/Linux/macOS release build workflow (`release.yml`) producing downloadable binaries & extension ZIP.
   - Expand `apps/extension` verification in a real browser environment.
   - Scaffold native Android Kotlin client (`apps/android`) with `UsageStats` + `VpnService` architecture.
   - Wire Ed25519 release-token paste/submit modal in `apps/desktop` directly to `POST /api/v1/commitment/release`.
