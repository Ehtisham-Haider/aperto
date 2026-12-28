# Aperto — Security Audit Report

> **Date:** 2026-12-28
> **Scope:** Desktop shell (`aperto-desktop`), enforcement daemon (`aperto-daemon`), core library (`aperto-core` / `@aperto/core`), MV3 browser extension (`apps/extension`), Android app (`apps/android`), iOS foundation (`apps/ios`), and platform installers/uninstallers.

## Audit Areas & Findings

| Area | Status | Findings & Controls |
|---|---|---|
| **IPC (`127.0.0.1:47321`)** | Hardened | Loopback-only bind (`127.0.0.1`). Origin allowlist permits only `127.0.0.1`, `localhost`, `chrome-extension://`, `moz-extension://`, `tauri://` (prefix-checked to block `127.0.0.1.evil.com`). Mutating requests require `Content-Type: application/json` to prevent form CSRF. **Residual risk:** any unprivileged local process can call loopback endpoints; mitigated by Commitment Lock enforcement inside the daemon. |
| **Privilege Boundaries** | Documented | `aperto-desktop` and `aperto-daemon` run as the current user by default. Hosts-file modification requires Administrator/root explicitly and fails gracefully with an actionable error when unprivileged. |
| **Process Restrictions** | Hardened | Process names validated by `is_safe_process_name()` (alphanumeric + `.-_ `, max 128 chars) before passing to `taskkill` / `pkill` with argument arrays (no shell interpolation). |
| **Hosts File Protection** | Hardened | Managed section delimited by explicit start/end markers; user entries preserved untouched; backup saved before first write; strict domain validation (`is_valid_block_domain`) rejects `localhost`, IPs, newlines, and `#` comments to prevent injection. Restore refused (403) while Commitment Lock is active. |
| **Configuration Modification** | Hardened | Atomic temp-file write + rename (`save_atomic`). `PUT /api/v1/config` rejects disabling enforcement, removing blocked domains/apps, disabling YouTube/Instagram selective rules, increasing `dailyLimitMinutes`, or resetting `usedMinutes` while Commitment Lock is active. |
| **Commitment Lock & Release Authorization** | Strong | Asymmetric **Ed25519** signatures. Only `publicKeyHex` is stored on the locked device; `privateKeyHex` stays off-device with the trusted contact. Single-use nonces prevent replay attacks; tokens include expiration timestamps and `commitmentId` binding. Verified in both unit tests and live E2E tests. |
| **Local Storage / Database** | Safe | Plain JSON stored in OS user config directory (`%APPDATA%\Aperto\config.json` / `~/.config/aperto/config.json`) on desktop and `MODE_PRIVATE` `SharedPreferences` (`allowBackup="false"`) on Android. Zero browsing history sent off-device. |
| **Signed Updates** | External Blocker | Release workflow generates `SHA256SUMS.txt` for all artifacts. Windows Authenticode and macOS Developer ID / notarization certificates are not yet provisioned; users should verify SHA-256 checksums before installation. |
| **Recovery & Uninstallation** | Hardened | Installers back up previous binaries (`Aperto.bak`) before upgrade. `aperto-daemon uninstall --restore-hosts` and platform uninstall scripts refuse to strip hosts/config while a Commitment Lock is active, preventing casual UI bypass. |

## Honest Tamper-Resistance Boundary

Aperto **does not** claim impossible tamper resistance. On a personal computer or phone where the user holds Administrator/root/developer privileges, a determined user can always terminate processes, edit system hosts files, or uninstall apps via OS admin tools. Aperto is engineered to **eliminate casual/impulsive bypass through the application UI** and enforce accountable friction via off-device Ed25519 Commitment Locks.
