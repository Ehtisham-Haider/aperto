# Product Requirements Document (PRD)

## Problem Statement
Ambitious users set annual resolutions, study goals, and career milestones, yet fail because modern platforms blend valuable educational content with infinite algorithmic feeds. Blunt website blockers force an unacceptable choice: lose the educational resource or lose focus.

## Target Personas
- **Students & Exam Candidates:** Need lecture videos & docs open while blocking Shorts, gaming, and social feeds.
- **Software Developers:** Need GitHub, MDN, docs, and programming tutorials open while blocking entertainment.
- **Digital Minimalists & Open-Source Advocates:** Want privacy-first, auditable, non-subscription self-control.

## Core Functional Scope
1. Goal, Resolution, Milestone, Task & Habit/Streak management (`@aperto/core`, `@aperto/desktop`).
2. Goal-aligned policy recommendations (user always retains control).
3. Isolated social media adapters: YouTube, Instagram, TikTok, Reddit, X, Facebook.
4. Privacy-first local hybrid content classifier (hard rules → allow/blocklists → weighted keywords → fallback).
5. Website categorization & custom rule engine.
6. Offline scheduler & daily recreation allowance with configurable reset time.
7. Trusted-contact Commitment Lock with signed single-use release tokens, expiration, replay protection & audit logs.
8. Cross-device sync with conflict resolution that never strips active local Commitment Lock restrictions.
9. Manifest V3 browser extension for real browser enforcement.
10. Public landing page with OS/architecture detection & honest compatibility matrix.
