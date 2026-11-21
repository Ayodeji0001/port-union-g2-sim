# AGENTS.md — Port Union G2 Simulator Software Factory

## Stack & Architectural Boundaries
- **Framework:** SvelteKit 5 (Svelte 5 runes `$state`, `$derived`, `$effect`), Tailwind CSS v4, TypeScript strict.
- **Core Logic:** Effect-TS (`effect`). All simulation physics/stepping, route schema validation, quiz state, voice coaching, and localStorage persistence live in `src/lib/domain/`, `src/lib/engine/`, and `src/lib/services/`.
- **Strict Separation:** Svelte components (`src/lib/components/`, `src/routes/`) render state and dispatch actions; never bury route math, schema parsing, or quiz scoring inside `.svelte` templates.
- **Map Engine:** MapLibre GL JS with zero-API-key styles (`day`, `satellite`, `night`).

## Canonical Commands (Run Before Claiming Done)
- `bun run lint` — Biome lint & formatting check
- `bun run check` — `svelte-check` + strict TypeScript validation
- `bun run test:unit` — Vitest unit & Effect-TS engine tests
- `bun run build` — Production SvelteKit build
- `bun run test:e2e` — Playwright E2E across Desktop (`1280×800`) and Mobile (`390×844`) viewports
- `bun run verify` — Full factory gate (`lint` + `check` + `test:unit` + `build` + `test:e2e`)

## Proof-of-Done Rules (Non-Negotiable)
1. **Never claim done on build or typecheck alone.** Run `bun run verify` and report exact observed pass counts.
2. **Never repeat a mistake twice.** If a bug or regression surfaces during development or E2E, add a Vitest unit test or Playwright assertion (or Biome rule) so it cannot recur.
3. **Keep UI zero-overlap on both Desktop and Mobile (`390×844`).** Any HUD change must pass Playwright mobile + desktop viewport checks with zero console errors.
4. **Effect-TS discipline:** Validate external/static data with `Schema`; model recoverable failures with `Data.TaggedError` instead of untyped `throw`.
5. **Repo-local skills:** Follow `.agents/skills/` (`tdd-effect`, `verify-proof`, `code-review`) when adding features or fixing bugs.
