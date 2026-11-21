---
name: code-review
description: Structured pre-commit review checklist for SvelteKit 5 + Effect-TS + MapLibre changes.
---

# Pre-Commit Review Checklist

1. **Architecture:** Are simulation math, quiz rules, and storage cleanly isolated in Effect-TS modules outside `.svelte` components?
2. **Svelte 5 Runes:** No legacy `$:` reactive statements or stale store subscriptions; effects clean up timers, animation frames, and MapLibre listeners on teardown.
3. **Mobile UX:** Tap targets ≥ 40px, `100dvh` safe-area compliance, no horizontal overflow at 390px width, bottom sheet does not block critical play/quiz controls.
4. **Driving Accuracy:** Ontario G2 rules accurate (40 km/h residential, 60 km/h Sheppard/Kingston, uphill w/ curb = wheels LEFT + E-brake, rear-window look while reversing, full stop behind stop bar).
5. **Tests:** Every new behavior or bug fix has a corresponding Vitest or Playwright test.
