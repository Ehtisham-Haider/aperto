# Security Requirements & Threat Model

## Core Threat Vectors & Mitigations
| Threat | Mitigation |
|---|---|
| Impulsive self-unlock during Commitment Lock | Ordinary unlock disabled; requires signed single-use release token from trusted contact. |
| Release token replay attack | Every token contains a unique cryptographic `nonce`; consumed nonces are persisted and rejected on reuse. |
| Forged release token | **Asymmetric Ed25519** digital signature verification (`node:crypto` in `@aperto/core`, `ed25519-dalek` in `crates/aperto-core`). The trusted contact holds the private key off-device; the locked device stores only the public key. |
| XSS / DOM injection in browser extension | Content scripts avoid `innerHTML` for dynamic content and render all strings via `textContent` / safe DOM APIs (`apps/extension/tests/extension.test.mjs` enforces this). |
| Daemon CSRF / unauthorized cross-origin writes | `aperto-daemon` binds strictly to `127.0.0.1` loopback and restricts `Access-Control-Allow-Origin` to localhost, `tauri://`, `chrome-extension://`, and `moz-extension://`. Active Commitment Lock blocks `PUT /api/v1/config` from disabling enforcement (`403 Forbidden`). |
| Stale/offline cloud sync disabling restrictions | `mergePolicyEnvelopes` guarantees remote failures or disabling envelopes cannot override an active local Commitment Lock. |
| Token expiration abuse | Strict `expiresAt` timestamp check rejects expired tokens and appends an audit entry. |
| Browsing history exfiltration | Local-first classification with zero outbound telemetry; external AI disabled unless explicitly opted in. |
| Accidental permanent lockout | Non-irreversible design: every commitment has an end date, temporary release, and emergency recovery audit path. |

## Privacy Policy Summary
- Aperto collects **zero** analytics, advertising identifiers, or browsing history on any server by default.
- Browser extension settings and blocked counts remain in `chrome.storage.local`.
- Desktop workspace state stays in local storage (SQLite + OS keystore in Phase 3).
