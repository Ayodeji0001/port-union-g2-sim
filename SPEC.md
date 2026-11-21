# Port Union G2 Road Test Simulator — Product & Technical Specification

## 1. Goal
Build a best-in-class, responsive Web + Installable PWA simulator for the **Toronto Port Union DriveTest Centre (91 Rylander Blvd, Scarborough, ON)** G2 road test. The app teaches the exact ideal pass sequence—lanes, painted road markings, Ontario speed limits, signals, full stops, observations, and parking maneuvers—using a Google Maps-like interactive 3D map, real aerial satellite road markings, a synchronized live road-marking visualizer, and an optional "Quiz Me" trap-check mode.

## 2. Core Architecture
- **Frontend & PWA:** SvelteKit 5 (Svelte 5 runes `$state` / `$derived` / `$effect`, `@sveltejs/adapter-static` SPA/PWA mode), Tailwind CSS v4, Lucide icons (`lucide-svelte`).
- **Core Simulation & Services (`effect` — Effect-TS):**
  - `src/lib/domain/schema.ts`: `Effect.Schema` definitions for `G2Route`, `RouteCheckpoint`, `QuizPrompt`, `LaneScene`, and `ManeuverGuide`. All route & quiz datasets are validated through `Schema.decodeUnknownSync` (and tested in Vitest).
  - `src/lib/engine/geo.ts`: Pure deterministic geo math (Haversine distance, cumulative polyline indexing, shortest-angle bearing interpolation, smooth lookahead heading).
  - `src/lib/engine/simulation.ts`: Effect-TS `SimulationEngine` service (typed errors, deterministic tick advancement, smooth acceleration/deceleration around stops & corners, 3-second stop dwells, Ontario signal lead-distance rules, and Quiz-Me pause triggers).
  - `src/lib/services/voiceCoach.ts`: Effect-TS `VoiceCoach` service wrapping Web Speech API (`SpeechSynthesis`) with typed fallback when unavailable (e.g., headless CI / muted).
  - `src/lib/services/progressStore.ts`: Effect-TS `ProgressStore` service persisting quiz scores, best readiness score, and completed checkpoints in `localStorage` with `Schema` decoding.
- **Map Engine:** MapLibre GL JS (zero API keys):
  - **Daylight (Default):** OpenFreeMap Liberty 3D vector tiles (Google Maps-style daylight aesthetic with 3D buildings, parks, crisp labels).
  - **Satellite (Real Road Markings):** Esri World Imagery high-resolution aerial photography of Toronto Port Union + CARTO Voyager road labels overlay—showing actual painted white stop bars, crosswalks, turn arrows, dashed lane dividers, and 91 Rylander parking bays.
  - **Night Nav:** CARTO Dark Matter vector/raster navigation style.

## 3. Port Union Routes (Exact OSM / OSRM Road Geometry)
1. **Route A · Durness Hill Loop (Most Common, ~2.17 km):**
   `91 Rylander Blvd Plaza` → `Rylander Blvd (W, 40)` → `Tideswell Blvd (N, 40 · Parallel Park)` → `Durness Ave (E, 40 · Uphill Park + 3-Point Turn)` → `Durnford Rd (N, 40 · Full Stop)` → `Sheppard Ave E (E, 60 · Lane Change)` → `Kingston Rd (SW, 60 · TTC Bus Flow)` → `Rylander Blvd (W, 40)` → `91 Rylander Plaza (Final Park)`.
2. **Route B · Vandorf & Extended Sheppard Loop (Common Alternate, ~2.60 km):**
   `91 Rylander Blvd Plaza` → `Rylander Blvd (W, 40)` → `Tideswell Blvd (N, 40 · Parallel Park + 3-Point Turn)` → `Vandorf St (NE, 40 · Hill Park)` → `Sheppard Ave E (SE, 60 · Extended 890m Lane Changes)` → `Kingston Rd (SW, 60)` → `Rylander Blvd (W, 40)` → `91 Rylander Plaza (Final Park)`.

## 4. Key UX Surfaces (Desktop + Mobile)
1. **Top Google Maps Turn Banner:** Distance countdown (`in 85 m`), crisp turn/maneuver icon, street name, lane guidance pill, and "Then" preview.
2. **Live Road Markings & Lane View (Compact HUD Strip + Expandable Road View):**
   - Synchronized overhead SVG road canvas showing **real Ontario road markings**: double yellow centerline, dashed white lane dividers, solid white curb edge, painted white STOP bar & zebra crosswalk, painted pavement arrows (`↑`, `↱`, `↰`), bus lane/stop markings, and painted parking bay lines.
   - Animates the exact **ideal car trajectory**: staying in the right driving lane, braking cleanly behind the white stop bar, keeping wheels straight while yielding on left turns, accelerating to 60 km/h before executing Mirror → Signal → Blind Spot lane changes, and returning to the right lane.
   - Highlights the common **fail mistake** (e.g., wide turn into left lane or crossing stop line) in subtle red dashed contrast.
3. **Floating Driving Cluster:** Authentic white/black Ontario `MAXIMUM 40` / `MAXIMUM 60` sign, live speedometer, animated amber turn signals, gear badge (`D`/`R`/`P`), and live examiner observation callouts (`Mirror → Signal → Blind Spot`, `L-R-L Scan`).
4. **Hybrid "Quiz Me" Mode:** Toggleable decision challenge. When enabled, the car automatically pauses ~25m before Port Union trap spots (stop lines, speed jumps, uphill parking, lane changes, TTC bus flow) and presents a crisp 3-option tactical check with instant examiner feedback and a running **G2 Pass Readiness Score**.
5. **4 Interactive Animated Maneuver Visualizers:** Step-by-step interactive diagrams for **Uphill Parking (Durness Special)**, **Parallel Parking**, **3-Point Turn (K-Turn)**, and **Final Plaza Reverse/Front Park** with steering wheel angle & gear state.
6. **Responsive Navigation Shell:**
   - Desktop: Full-bleed 3D map, floating nav HUD, bottom playback dock, collapsible right drawer (Checkpoints / Road Guide / Pass Traps).
   - Mobile (`390×844`+): True Google Maps mobile layout—full-bleed `100dvh` map, compact top turn banner, floating speed + road-markings mini-card, thumb-friendly bottom playback bar, and expandable bottom sheet.

## 5. Software Factory & Continuous Verification
Every commit and PR must pass `bun run verify`:
1. `bun run lint` — Biome check (lint + formatting)
2. `bun run check` — `svelte-check` + TypeScript strict verification
3. `bun run test:unit` — Vitest deterministic Effect-TS engine, schema, geo, and quiz state-machine tests
4. `bun run build` — Production SvelteKit static build
5. `bun run test:e2e` — Playwright automated browser suite running against both **Desktop (`1280×800`)** and **Mobile (`390×844`)** viewports verifying zero console/page errors, map boot, playback advancement, map layer switching (`Day`/`Satellite`/`Night`), Road Markings View, Quiz Me decision flow, and Maneuver Visualizer.
