# Installing & Running Aperto (v0.2.0)

## 1. Browser Extension (Chrome, Edge, Brave, Arc)
```bash
pnpm install
pnpm --filter @aperto/extension build
```
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `D:\Aperto\apps\extension\dist`.
4. The popup displays whether `aperto-daemon` is connected and lets you click **Sync**.

## 2. Native Enforcement Daemon (`aperto-daemon`)
Build from source (requires Rust toolchain):
```bash
cargo build --release --package aperto-daemon
```
Commands:
- `aperto-daemon status` — print live config & Commitment Lock state.
- `aperto-daemon serve --port 47321` — start local loopback IPC server (`127.0.0.1:47321`).
- `aperto-daemon check-url "https://www.youtube.com/shorts/abc123"` — test classification locally.
- `aperto-daemon apply-hosts --dry-run` — preview hosts-file blocklist safely.
- `aperto-daemon apply-hosts` — write marker-delimited blocklist (requires Administrator/root; backs up original first).
- `aperto-daemon restore-hosts` — remove Aperto's managed blocklist cleanly.
- `aperto-daemon scan-apps` — detect running processes matching blocked rules.
- `aperto-daemon keygen` — generate an **Ed25519** keypair for a trusted contact.

### Auto-start Services
- **Windows (ARM64 / x64):** `powershell -ExecutionPolicy Bypass -File packaging/windows/register-task.ps1`
- **Linux (`systemd`):** Copy `packaging/linux/aperto-daemon.service` to `/etc/systemd/system/` and enable with `systemctl enable --now aperto-daemon`.
- **macOS (`launchd`):** Copy `packaging/macos/dev.aperto.daemon.plist` to `/Library/LaunchDaemons/` and load with `launchctl load`.

## 3. Security Note on Trusted-Contact Ed25519 Keypair
Run `aperto-daemon keygen` **off the locked device** (on your trusted contact's device). Store ONLY `publicKeyHex` on your locked device; keep `privateKeyHex` exclusively with your trusted contact.
