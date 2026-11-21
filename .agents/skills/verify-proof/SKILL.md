---
name: verify-proof
description: Proof-first verification gate before committing or opening a PR.
---

# Proof-First Verification Gate

Before declaring any feature or fix complete:
1. Run `bun run lint` and `bun run check` — zero errors or warnings.
2. Run `bun run test:unit` — all Effect-TS engine, schema, and geo tests pass.
3. Run `bun run build` — production static bundle compiles cleanly.
4. Run `bun run test:e2e` — Playwright verifies Desktop (1280x800) and Mobile (390x844) flows with zero uncaught `pageerror` or console errors.
5. Inspect generated screenshots/UI state when visual layout changed.
6. Only then commit and push to GitHub.
