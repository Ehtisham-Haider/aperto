# Security Policy

## Supported Versions
| Version | Supported |
|---|---|
| `0.1.x` (alpha) | Yes |

## Reporting a Vulnerability
Because Aperto manages sensitive focus rules, Commitment Lock authorization tokens, and local browsing filters, we treat security reports as highest priority.

- **Do NOT open a public GitHub issue for security vulnerabilities.**
- Email **contact@ehtishamhaider.dev** with subject `[SECURITY] <short description>` or use GitHub Private Vulnerability Reporting.
- Include reproduction steps, affected component (`@aperto/core`, `@aperto/extension`, `@aperto/desktop`, `crates/aperto-core`), and potential impact.

## Security Commitments
- Local-first by default; no covert surveillance or hidden remote overrides.
- Commitment Lock release tokens are cryptographically signed, single-use, expiring, and replay-protected.
- We will acknowledge reports within 48 hours and provide a remediation timeline.
