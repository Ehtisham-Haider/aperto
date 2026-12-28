# Contributing to Aperto

Thank you for helping build Aperto — an open-source, privacy-first digital distraction control and goal achievement system.

## Principles
1. **Honesty over hype:** Never document a planned capability as implemented.
2. **Privacy by default:** Never add telemetry, tracking pixels, or external data exfiltration without explicit user opt-in.
3. **Selective control, not blunt blocking:** Prefer granular, goal-aligned filters and independent platform adapters.
4. **Tested behavior:** Every enforcement rule, scheduler edge case, and cryptographic token check requires automated tests.

## Development Workflow
1. Fork or branch from `main` using descriptive names (`feature/...`, `bugfix/...`, `docs/...`).
2. Install dependencies: `pnpm install`
3. Run verification before opening a PR:
   ```bash
   pnpm typecheck
   pnpm test:core
   pnpm build
   ```
4. Open a pull request explaining the problem, solution, tests run, and any platform limitations.

## Reporting Bugs & Feature Requests
Use the issue templates in `.github/ISSUE_TEMPLATE/`. Please include your OS, architecture (`x64`/`ARM64`), browser version (if extension-related), and steps to reproduce.
