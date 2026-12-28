# Aperto — Project State

> Persistent source of truth for continuity across sessions. Read this first when resuming.

- **Product Name:** Aperto
- **Tagline:** Open to what matters. Closed to the noise.
- **Repository:** https://github.com/Ehtisham-Haider/aperto
- **Local Directory:** `D:\Aperto`
- **Current Phase:** Phase 1–2 (Foundation + First Functional Vertical Slice)
- **Active Branch:** `main` (bootstrapping initial repository; feature branches follow)
- **Host Environment:** Windows 11 Pro ARM64 (Build 26300), Node.js v22.23.4, pnpm 11.15.1, Python 3.13.1, JDK 17, VS 2022, Chrome/Edge/Firefox, Git 2.56.1, GitHub CLI 2.108.0 (`Ehtisham-Haider`). Rust (`rustc`/`cargo`) not yet installed on host; `crates/aperto-core` is scaffolded alongside full executable TypeScript core (`packages/core`).
- **Completed:**
  - Environment inspection & toolchain audit
  - Competitive market research (Freedom, Cold Turkey, Opal, One Sec, ScreenZen, StayFocusd, LeechBlock, SelfControl, RescueTime, Forest, open-source tools)
  - Brand naming research (30 candidates evaluated; `Weir`, `Kanso`, `Waymark`, `Sluice` rejected due to collisions; `Aperto` selected)
  - `D:\Aperto` monorepo scaffolded & public GitHub repo created
  - Brand identity & UI mockup image generation launched via `image-generator`
- **In Progress:**
  - Documentation suite & architecture diagrams
  - `@aperto/core` shared engine (goals, policies, hybrid classifier, scheduler, daily allowance, Commitment Lock cryptographic protocol, website/YouTube/Instagram adapters)
  - `@aperto/extension` Manifest V3 browser extension (real YouTube Shorts/Feed/Autoplay & Instagram Reels filtering + website blocking)
  - `@aperto/desktop` React + Tailwind desktop dashboard (Tauri 2-ready shell with interactive live state backed by `@aperto/core`)
  - `@aperto/web` Landing page with OS/architecture detection, interactive demo, download hub
  - GitHub Actions CI & marketing launch kit
- **Blockers:**
  - Rust toolchain (`rustup`/`cargo`) not installed yet on host; will install or keep `crates/aperto-core` verified in GitHub Actions CI (`windows-latest` / `ubuntu-latest`).
  - Gmail plugin authenticated as `ehtishamhaider.dev@gmail.com` while directive specifies `contact@ehtishamhaider.dev` — send-as alias should be verified before sending any cold outreach.
