# Installing & Running Aperto (v0.9.0)

## 1. Prebuilt Binaries (Recommended)
Download the latest release from [GitHub Releases](https://github.com/Ehtisham-Haider/aperto/releases/latest):
- `aperto-daemon-windows-arm64.exe` — Windows 11 ARM64
- `aperto-daemon-windows-x64.exe` — Windows 10/11 x64
- `aperto-daemon-linux-x64` — Linux x64
- `aperto-daemon-macos-arm64` — macOS Apple Silicon (ARM64)
- `aperto-extension-mv3.zip` — Chromium Manifest V3 extension
- `SHA256SUMS.txt` — SHA-256 checksums for every release artifact

Verify integrity before running:
- **Windows (PowerShell):** `Get-FileHash .\aperto-daemon-windows-arm64.exe -Algorithm SHA256`
- **Linux / macOS:** `sha256sum -c SHA256SUMS.txt` (or `shasum -a 256 -c SHA256SUMS.txt`)

## 2. Browser Extension (Chrome, Edge, Brave, Arc)
```bash
pnpm install
pnpm --filter @aperto/extension build
```
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/dist` (or extract `aperto-extension-mv3.zip`).
4. The popup displays whether `aperto-daemon` is connected and lets you click **Sync**.

## 3. Native Enforcement Daemon (`aperto-daemon`)
Build from source (requires Rust toolchain):
```bash
cargo build --release --package aperto-daemon
```
Commands:
- `aperto-daemon status` — print live config & Commitment Lock state.
- `aperto-daemon serve --port 47321 [--auto-enforce-secs 30]` — start local loopback IPC server (`127.0.0.1:47321`) with optional background process enforcement loop.
- `aperto-daemon check-url "https://www.youtube.com/shorts/abc123"` — test classification locally.
- `aperto-daemon apply-hosts --dry-run` — preview hosts-file blocklist safely.
- `aperto-daemon apply-hosts` — write marker-delimited blocklist (requires Administrator/root; backs up original first).
- `aperto-daemon restore-hosts` — remove Aperto's managed blocklist cleanly.
- `aperto-daemon scan-apps` — detect running processes matching blocked rules.
- `aperto-daemon keygen` — generate an **Ed25519** keypair for a trusted contact.
- `aperto-daemon sign-release <commitment_id> <private_key_hex> <temporary|permanent|emergency> [approved_by] [ttl_minutes] [duration_minutes]` — issue a signed single-use release token off-device.
- `aperto-daemon verify-release '<token_json>'` — verify and apply a signed release token locally.

### Auto-start Services
- **Windows (ARM64 / x64):** `powershell -ExecutionPolicy Bypass -File packaging/windows/register-task.ps1`
- **Linux (`systemd`):** Copy `packaging/linux/aperto-daemon.service` to `/etc/systemd/system/` and enable with `systemctl enable --now aperto-daemon`.
- **macOS (`launchd`):** Copy `packaging/macos/dev.aperto.daemon.plist` to `/Library/LaunchDaemons/` and load with `launchctl load`.

## 4. Security Note on Trusted-Contact Ed25519 Keypair
Run `aperto-daemon keygen` **off the locked device** (on your trusted contact's device). Store ONLY `publicKeyHex` on your locked device; keep `privateKeyHex` exclusively with your trusted contact.
