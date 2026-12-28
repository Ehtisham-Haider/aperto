# Changelog

All notable changes to Aperto are documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-28
### Added
- Monorepo structure (`packages/core`, `apps/desktop`, `apps/extension`, `apps/web`, `crates/aperto-core`).
- Brand identity ("Aperto — Open to what matters. Closed to the noise."), brand assets, and UI mockups.
- Complete documentation suite (`docs/`) including PRD, SRS, architecture designs, Mermaid diagrams, security/threat model, privacy policy, and testing strategy.
- `@aperto/core`: Goal management, policy engine, hybrid local content classifier, offline scheduler with daily recreation allowances, Commitment Lock cryptographic single-use release tokens, website categorizer, and isolated social media adapters (YouTube, Instagram, TikTok, Reddit, X, Facebook).
- `@aperto/extension`: Manifest V3 browser extension for selective YouTube/Instagram filtering and website blocking.
- `@aperto/desktop`: Cross-platform desktop UI implementing the Aperto design system and core workflows.
- `@aperto/web`: Landing page with OS/architecture detection, interactive feature demo, platform compatibility matrix, and download hub.
- GitHub Actions CI workflow, issue/PR templates, and New Year 2027 launch marketing kit.
