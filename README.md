<p align="center">
  <img src="assets/brand/aperto-logo-icon.png" alt="Aperto Logo" width="88" />
</p>

<h1 align="center">Aperto</h1>

<p align="center">
  <strong>Open to what matters. Closed to the noise.</strong>
</p>

<p align="center">
  An open-source, privacy-first, cross-platform digital distraction control and goal achievement system.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0D9488.svg" alt="MIT License" /></a>
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/status-v0.1.0%20alpha-D97706.svg" alt="Status: v0.1.0 alpha" /></a>
  <a href="#architecture"><img src="https://img.shields.io/badge/privacy-local--first-0F172A.svg" alt="Privacy: Local-First" /></a>
</p>

---

## Philosophy

> **Don't disconnect people from the digital world. Help them control which parts of it deserve their attention.**

Most website blockers are blunt instruments: they shut off an entire platform like YouTube or Reddit, forcing you to choose between losing educational resources or drowning in algorithmic feeds. **Aperto** lets you keep the signal while filtering out the noise—and ties every rule directly to your personal goals, resolutions, and daily recreation allowance.

## What's Implemented Today (v0.1.0)

We keep our documentation strictly honest about what is **working now** versus what is **planned**:

| Component | Status | Details |
|---|---|---|
| **`@aperto/core`** (`packages/core`) | Implemented & Tested | Goals, resolutions, milestones, tasks, streaks, goal-aligned policy engine, hybrid local content classifier, offline scheduler with daily recreation allowances, Commitment Lock cryptographic single-use release tokens, website categorizer, and isolated social media adapters (YouTube, Instagram, TikTok, Reddit, X, Facebook). |
| **`@aperto/extension`** (`apps/extension`) | Implemented (MV3) | Chrome/Edge/Firefox-compatible Manifest V3 extension for granular YouTube (Shorts, Home Feed, Recommendations, Autoplay, channel/keyword rules) and Instagram (Reels, Explore, Suggested posts) filtering plus website category blocking. |
| **`@aperto/desktop`** (`apps/desktop`) | Implemented (Web/Desktop UI) | Interactive desktop workspace covering Onboarding, Dashboard, Goals & Resolutions, Tasks, Social Media Filters (YouTube & Instagram), Website Restrictions, App Restrictions, Scheduling, Commitment Lock, Trusted Contacts, Analytics, Devices, Privacy & Settings. |
| **`@aperto/web`** (`apps/web`) | Implemented | Landing page with OS/architecture detection, interactive live filter demo, platform compatibility matrix, documentation links, and FAQ. |
| **`crates/aperto-core`** (`crates/aperto-core`) | Scaffolded | Rust workspace crate mirroring core domain structures & commitment lock verification (compiled via CI / local `rustup`). |
| **OS-Native Daemons** (Windows/Linux/macOS/Android/iOS) | Planned (Phases 3–6) | Documented in [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) and [ROADMAP.md](ROADMAP.md). |

## Monorepo Structure

```text
aperto/
├── apps/
│   ├── desktop/          # Desktop workspace UI (React + TypeScript + Tailwind, Tauri 2-ready)
│   ├── extension/        # Manifest V3 browser extension (YouTube, Instagram, web filtering)
│   └── web/              # Public landing page with OS/architecture detection
├── packages/
│   └── core/             # Shared TypeScript core engine + automated unit/integration tests
├── crates/
│   └── aperto-core/      # Rust core crate for native desktop & system services
├── docs/                 # Full product, architecture, design, security & QA documentation
├── assets/               # Brand identity, logo, hero artwork, UI mockups, screenshots
├── marketing/            # New Year 2027 campaign, HTML email template, creator outreach CSV
└── .github/              # GitHub Actions CI, issue & PR templates
```

## Quick Start

```bash
# Prerequisites: Node.js >= 20, pnpm >= 9
pnpm install

# Run core engine tests
pnpm test:core

# Build everything (core, extension, desktop, web)
pnpm build

# Start desktop UI in dev mode
pnpm dev:desktop

# Start landing page in dev mode
pnpm dev:web
```

### Loading the Browser Extension (Developer Mode)
1. Build the extension: `pnpm build:extension`
2. Open Chrome/Edge → `chrome://extensions` → enable **Developer mode**
3. Click **Load unpacked** → select `apps/extension/dist`

## Architecture

See [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) and editable Mermaid diagrams in [docs/diagrams/](docs/diagrams/).

## Documentation

- [Product Vision](docs/PRODUCT_VISION.md) · [PRD](docs/PRD.md) · [SRS](docs/SRS.md)
- [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md) · [Database Design](docs/DATABASE_DESIGN.md) · [API Specification](docs/API_SPECIFICATION.md)
- [Brand Guidelines](docs/BRAND_GUIDELINES.md) · [UI/UX Guidelines](docs/UI_UX_GUIDELINES.md)
- [Security Requirements](docs/SECURITY_REQUIREMENTS.md) · [Threat Model](docs/THREAT_MODEL.md) · [Privacy Policy](docs/PRIVACY_POLICY.md)
- [Testing Strategy](docs/TESTING_STRATEGY.md) · [Development Guide](docs/DEVELOPMENT_GUIDE.md) · [Release Process](docs/RELEASE_PROCESS.md)
- [Competitive Research Report](docs/COMPETITIVE_RESEARCH.md)

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Security issues should follow [SECURITY.md](SECURITY.md).

Licensed under the [MIT License](LICENSE).
