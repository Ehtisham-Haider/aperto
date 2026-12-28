# Software Requirements Specification (SRS) & Traceability

| Req ID | Requirement | Module | Status | Verified By |
|---|---|---|---|---|
| FR-01 | Create/track goals, resolutions, milestones, tasks & streaks | `@aperto/core/goals`, `@aperto/desktop` | Implemented | `packages/core/tests/core.test.ts` |
| FR-02 | Suggest digital policy presets per goal category | `@aperto/core/goals` | Implemented | `core.test.ts` |
| FR-03 | Block YouTube Shorts/Home/Recommendations/Autoplay while keeping tutorials | `@aperto/core/adapters`, `@aperto/extension` | Implemented | `core.test.ts`, `extension.test.mjs` |
| FR-04 | Block Instagram Reels/Explore while preserving DMs | `@aperto/core/adapters`, `@aperto/extension` | Implemented | `core.test.ts` |
| FR-05 | Categorize websites & enforce unknown-site fallback policy | `@aperto/core/websites` | Implemented | `core.test.ts` |
| FR-06 | Offline scheduling & daily recreation allowance reset | `@aperto/core/scheduler` | Implemented | `core.test.ts` |
| FR-07 | Commitment Lock with signed single-use release tokens & replay guard | `@aperto/core/commitment` | Implemented | `core.test.ts` |
| FR-08 | Offline-safe sync merge preserving local Commitment Lock | `@aperto/core/sync` | Implemented | `core.test.ts` |
| FR-09 | OS & architecture detection on landing page | `@aperto/web` | Implemented | Manual / build check |
| FR-10 | Windows/Linux/macOS native hosts & process enforcement daemon | `crates/aperto-core` | Planned (Phases 3–5) | Roadmap |
| FR-11 | Android Kotlin (`UsageStats`, `Accessibility`, `VpnService`) | Mobile | Planned (Phase 4) | Roadmap |
| FR-12 | iOS Screen Time (`FamilyControls`, `ManagedSettings`) | Mobile | Planned (Phase 6) | Roadmap |

## Non-Functional Requirements
- **NFR-01 Privacy:** Zero telemetry or third-party browsing history transmission by default.
- **NFR-02 Latency:** Local rule classification executes in < 5ms per navigation candidate.
- **NFR-03 Resilience:** Cloud/network failures must never silently remove active restrictions.
- **NFR-04 Security:** Constant-time cryptographic verification for Commitment Lock release tokens.
- **NFR-05 Accessibility:** WCAG AA contrast (`#0F172A` on `#F8FAFC` / `#FFFFFF`, `#FFFFFF` on `#0D9488`).
