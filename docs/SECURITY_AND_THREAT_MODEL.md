# Security Requirements & Threat Model

## Core Threat Vectors & Mitigations
| Threat | Mitigation |
|---|---|
| Impulsive self-unlock during Commitment Lock | Ordinary unlock disabled; requires signed single-use release token from trusted contact. |
| Release token replay attack | Every token contains a unique cryptographic `nonce`; consumed nonces are persisted and rejected on reuse. |
| Forged release token | Constant-time HMAC-SHA256 verification (`crypto.timingSafeEqual`); upgradeable to asymmetric Ed25519 in Phase 3 native daemon. |
| Stale/offline cloud sync disabling restrictions | `mergePolicyEnvelopes` guarantees remote failures or disabling envelopes cannot override an active local Commitment Lock. |
| Token expiration abuse | Strict `expiresAt` timestamp check rejects expired tokens and appends an audit entry. |
| Browsing history exfiltration | Local-first classification with zero outbound telemetry; external AI disabled unless explicitly opted in. |
| Accidental permanent lockout | Non-irreversible design: every commitment has an end date, temporary release, and emergency recovery audit path. |

## Privacy Policy Summary
- Aperto collects **zero** analytics, advertising identifiers, or browsing history on any server by default.
- Browser extension settings and blocked counts remain in `chrome.storage.local`.
- Desktop workspace state stays in local storage (SQLite + OS keystore in Phase 3).
