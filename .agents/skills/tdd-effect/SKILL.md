---
name: tdd-effect
description: Test-driven workflow for Effect-TS domain schemas, simulation engine, and services.
---

# TDD for Effect-TS Modules

1. Define/update the `Schema` and `Data.TaggedError` types in `src/lib/domain/schema.ts` first.
2. Write failing Vitest tests in `src/lib/**/*.test.ts` covering:
   - Schema validation (valid + malformed inputs)
   - Deterministic simulation stepping (speed ramps, 3-second full stop dwells, Ontario signal lead distance, quiz pauses)
   - Quiz scoring & state transitions
3. Implement the minimal pure Effect service/layer to make all tests green.
4. Run `bun run test:unit && bun run check`.
