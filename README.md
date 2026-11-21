# Port Union G2 Road Test Simulator (Toronto DriveTest)

Interactive Google Maps-style G2 driving test simulator for the **Toronto Port Union DriveTest Centre (91 Rylander Blvd, Scarborough, ON)** — built with **SvelteKit 5**, **Effect-TS**, **Tailwind CSS v4**, and **MapLibre GL JS**, designed for both desktop web and installable mobile PWA.

## Key Features
- **Exact Real Port Union Streets (OSM / OSRM geometry):**
  - **Route A · Durness Hill Loop** (*Most Common*): `91 Rylander Blvd` → `Rylander Blvd (40)` → `Tideswell Blvd (40 · Parallel Park)` → `Durness Ave (40 · Uphill Park + 3-Point Turn)` → `Durnford Rd (40)` → `Sheppard Ave E (60 · Lane Change)` → `Kingston Rd (60 · TTC Bus Flow)` → `Rylander Blvd` → `91 Rylander Plaza`.
  - **Route B · Vandorf & Extended Sheppard Loop** (*Common Alternate*): `91 Rylander Blvd` → `Full Tideswell Blvd` → `Vandorf St (40 · Hill Park)` → `Extended Sheppard Ave E (60 · 890m Lane Changes)` → `Kingston Rd (60)` → `Rylander Blvd`.
- **3 Instant Map Modes (Zero API Keys):**
  - **Map (Daylight):** 3D Google Maps-style vector navigation tiles (OpenFreeMap Liberty).
  - **Real Markings (Satellite):** High-res Esri World Imagery aerial photography + street labels so you can see actual painted white stop bars, crosswalks, turn pockets, and 91 Rylander parking bays.
  - **Night:** Sleek dark cockpit navigation map.
- **Live Synchronized Road Markings & Lane View:** Compact HUD PIP + expandable Road Markings Studio showing exact Ontario pavement markings (double yellow centerline, dashed white dividers, white stop bars, zebra crosswalks, right-lane discipline, accelerate-to-60-then-lane-change flow, wheels straight while waiting on left turns, and toggleable red fail-trap overlays).
- **Hybrid "Quiz Me" Mode:** Pauses automatically before real Port Union fail traps (sidewalk stop, Durness uphill wheel direction, rear-window reversing, Sheppard lane changes) with instant examiner feedback and a persistent **G2 Readiness Score**.
- **4 Interactive Animated Maneuver Visualizers:** Step-by-step top-down diagrams with front wheel angle, gear, and signal state for **Uphill Parking**, **Parallel Parking**, **3-Point Turn**, and **Final Plaza Reverse/Front Park**.
- **Voice Coach:** Optional spoken examiner cues via Web Speech API.

## Software Factory & Continuous Verification
See [AGENTS.md](./AGENTS.md) and [SPEC.md](./SPEC.md) for architecture rules and `.agents/skills/` for local agent playbooks.

```bash
bun install
bun run dev        # Start local dev server (accessible on phone over LAN)
bun run verify     # Full factory gate: Biome lint + svelte-check + Vitest + Build + Playwright (Desktop & Mobile)
```
