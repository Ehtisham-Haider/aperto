# Installing, Upgrading & Uninstalling Aperto

> **Latest Release:** `v0.9.0` (release artifacts verified with `SHA256SUMS.txt`).
> **Note on browser extensions:** Chrome, Edge, and Brave prohibit silent automatic extension installation without enterprise policy or store listing. Install Aperto's MV3 extension explicitly via Developer Mode.

## 1. Windows 11 (ARM64 & x64)

### Option A: Native NSIS Installer (Recommended)
Download from [GitHub Releases](https://github.com/Ehtisham-Haider/aperto/releases/latest):
- `Aperto-Setup-windows-arm64.exe` — Windows 11 ARM64
- `Aperto-Setup-windows-x64.exe` — Windows 10/11 x64

The installer:
1. Installs `aperto-desktop.exe` (native desktop app shell) and `aperto-daemon.exe` (background enforcement daemon) to `%LOCALAPPDATA%\Programs\Aperto`.
2. Creates Start Menu and Desktop shortcuts.
3. Registers the `ApertoDaemon` logon scheduled task (`--auto-enforce-secs 30`).
4. Registers an entry in **Settings → Apps → Installed apps** with a Commitment-Lock-aware uninstaller.

### Option B: PowerShell Install / Upgrade Script
```powershell
powershell -ExecutionPolicy Bypass -File packaging/windows/install.ps1 -SourceDir <path-to-binaries>
```
Previous binaries are backed up to `%LOCALAPPDATA%\Programs\Aperto.bak` before upgrade for rollback safety.

### Safe Uninstall (Windows)
- Use **Settings → Apps → Aperto → Uninstall**, or run:
```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Aperto\uninstall.ps1"
```
Add `-PurgeConfig` to delete local settings/goals. Uninstallation refuses to proceed while an active **Commitment Lock** is enabled until released with a valid Ed25519 token.

## 2. Linux (x64)

### Option A: Debian / Ubuntu `.deb` Package
```bash
sudo dpkg -i aperto_<version>_amd64.deb
sudo systemctl enable --now aperto-daemon.service
```
Launch **Aperto** from your desktop application menu or run `aperto-desktop`.

### Option B: Install Script
```bash
sudo bash packaging/linux/install.sh
```

### Safe Uninstall (Linux)
```bash
sudo bash packaging/linux/uninstall.sh          # preserves config
sudo bash packaging/linux/uninstall.sh --purge-config
```

## 3. macOS (Apple Silicon ARM64)

1. Download `Aperto-<version>-macos-arm64.dmg` (or build with `bash packaging/macos/build-app.sh`).
2. Drag `Aperto.app` into `/Applications`.
3. Because Developer ID notarization certificates are not yet provisioned, verify checksum via `shasum -a 256 -c SHA256SUMS.txt` before opening.
4. Optional background LaunchDaemon: copy `packaging/macos/dev.aperto.daemon.plist` to `/Library/LaunchDaemons/` and load with `sudo launchctl load`.

### Safe Uninstall (macOS)
```bash
sudo bash packaging/macos/uninstall.sh
```

## 4. Android

- Download `aperto-android-debug.apk` from GitHub Actions artifacts (or build from source in `apps/android/` with Gradle 8.10+ / Android SDK 35).
- Enable **Install unknown apps** for your file manager/browser to sideload the APK.
- Inside Aperto, tap **Activate Shield** to grant Android VPN permission (`VpnService`) for local-only domain filtering.

## 5. iOS

- See [`apps/ios/ENTITLEMENTS.md`](../apps/ios/ENTITLEMENTS.md).
- Native SwiftUI source lives in `apps/ios/ApertoApp/` and `apps/ios/ApertoCore/`.
- System-wide shields require Apple's external `com.apple.developer.family-controls` entitlement; Aperto cannot distribute a Screen-Time-enabled App Store build until Apple approves that entitlement.

## 6. Browser Extension (Chrome, Edge, Brave, Arc)

1. Download and extract `aperto-extension-mv3.zip` (or run `pnpm --filter @aperto/extension build`).
2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder (or `apps/extension/dist`).
5. Click the Aperto icon to verify daemon connection and click **Sync**.

## 7. Trusted-Contact Ed25519 Keypair

Run off the locked device (on your trusted contact's computer):
```bash
aperto-daemon keygen
```
Store **only** `publicKeyHex` on the locked device. Keep `privateKeyHex` exclusively with the trusted contact.
Issue an off-device release token:
```bash
aperto-daemon sign-release <commitment_id> <private_key_hex> <temporary|permanent|emergency> [approved_by] [ttl_minutes] [duration_minutes]
```

## 8. Integrity Verification

- **Windows (PowerShell):** `Get-FileHash .\Aperto-Setup-windows-arm64.exe -Algorithm SHA256`
- **Linux / macOS:** `sha256sum -c SHA256SUMS.txt` (or `shasum -a 256 -c SHA256SUMS.txt`)
