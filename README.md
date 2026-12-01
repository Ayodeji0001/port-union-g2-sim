<div align="center">

# Port Union G2 Road Test Simulator

**Interactive 3D driving simulator & examiner coach for the Toronto Port Union DriveTest Centre (91 Rylander Blvd, Scarborough, ON).**

[![Live Demo](https://img.shields.io/badge/Live_Demo-port--union--g2--sim-2563eb?style=for-the-badge)](https://port-union-g2-sim-iota.vercel.app)
[![SvelteKit 5](https://img.shields.io/badge/SvelteKit_5-ff3e00?style=for-the-badge&logo=svelte&logoColor=white)](https://svelte.dev)
[![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org)
[![Effect-TS](https://img.shields.io/badge/Effect--TS-111827?style=for-the-badge)](https://effect.website)

<br />

![Port Union G2 Simulator — Rylander & Tideswell 3-Way All-Way Stop](./docs/screenshots/cockpit-all-way-stop.png)

*Stopping behind the white bar at the Rylander Blvd & Tideswell Blvd 3-Way All-Way Stop with cross-traffic turn-taking, live Ontario sign coaching, and predictive right-turn lane guidance.*

</div>

---

## Why This Exists

Most G2 test mistakes at **Port Union DriveTest** happen on the same handful of local traps: rolling over the plaza sidewalk on exit, missing the 3-second All-Way Stop at Rylander & Tideswell, turning wheels the wrong way on Durness Ave's subtle uphill grade, failing to hold 60 km/h during Sheppard Ave E lane changes, or carrying arterial speed back onto 40 km/h Rylander Blvd.

This simulator reconstructs the **actual 80-street Port Union OpenStreetMap road network** in real-time 3D so you can preview every turn, sign, maneuver, traffic interaction, and examiner expectation before test day — on desktop or phone, with zero API keys required.

---

## Real Port Union Routes

Both commonly tested Port Union G2 loops are modeled directly on real street geometry starting and ending at **91 Rylander Blvd**:

| Route | Distance | Highlights & Tested Scenarios |
| :--- | :--- | :--- |
| **Route A · Durness Hill Loop** *(Most Common)* | `2.27 km` | Plaza Exit Stop → Rylander Blvd (40) → **3-Way All-Way Stop** → Tideswell School Zone & **Parallel Park** → Durness Ave **Uphill Park** → Durnford Rd South **180° Out-and-Back 3-Point Turn** → Sheppard Ave E (60 · **Lane Change & Cyclist**) → Kingston Rd (60 · **TTC Route 86 Bus**) → Rylander 60→40 Drop & **Left-Turn Yield** |
| **Route B · Vandorf & Extended Sheppard** *(Common Alternate)* | `2.70 km` | Plaza Exit Stop → Rylander Blvd → **3-Way All-Way Stop** → Full Tideswell Blvd (**Parallel Park**) → Bonnydon Cres **180° Out-and-Back 3-Point Turn** → Vandorf St (**Hill Park**) → Extended Sheppard Ave E (**890 m · 60 km/h Lane Changes**) → Kingston Rd (**TTC Route 86 Bus**) → Rylander Return & **Left-Turn Yield** |

---

## Key Features

### 3D Cockpit & Synchronized Navigation Map
- **3 Instant Layouts:** Switch seamlessly between **Split View** (3D FSD + live MapLibre navigation map), **Fullscreen 3D FSD**, and **Fullscreen Map**.
- **Day, Dark & 8 cm Aerial Modes:** Unified Positron Day and Obsidian Dark cockpit themes plus high-resolution Esri aerial satellite imagery to inspect real painted road markings and 91 Rylander parking bays.
- **Camera & Vehicle Options:** Toggle **Chase Cam** or **Driver POV**, scrub to any checkpoint on the timeline, adjust playback speed (`0.5×` – `4×`), and switch between 3 player vehicles (`TSLA`, `CAR`, `SDN`).

### Authentic Ontario Maneuvers & Physics
- **5-Step Parallel Parking:** Pull alongside target car → signal right → reverse at 45° with active white reverse lights → counter-steer → straighten ≤30 cm from the curb (`P` + E-brake) → signal left to rejoin traffic.
- **True 180° Out-and-Back Three-Point Turn:** Executed on real Port Union residential side streets (Durnford Rd South & Bonnydon Cres) with curb stop, `D → R → D` shifting, turn signals at every leg, and continuous outbound exit in the opposite direction.
- **Uphill Curb Parking:** Models Durness Ave's real uphill slope with visible hard-left ("Up, Up & Away") front wheel lock.
- **Realistic Motion:** Continuous corner smoothing, body pitch/roll/heave suspension dynamics, brake lights, white reverse lamps, and synchronized front/rear amber turn signals.

### Living Traffic, Ontario Signs & 3-Second Holds
- **Car-to-Car Right-of-Way:** At the **Rylander & Tideswell 3-Way All-Way Stop**, a cross-traffic SUV stops and clears across during your 3-second hold while the next sedan stops behind its white bar with red brake lights and yields for your turn.
- **Real Port Union Hazards:** **TTC Route 86 Bus** slowing with amber right blinker at the Kingston Rd glass shelter, **Sheppard Ave E road cyclist** (Ontario 1 m passing buffer), **Plaza Exit** cross traffic, and **91 Rylander Return** oncoming left-turn yield with wheels kept straight.
- **Complete 3D Ontario Signage & Signals:** Retroreflective night-visible `STOP`, `ALL WAY` (all 3 approaches), `MAXIMUM 40/60`, fluorescent `SCHOOL 40`, `HILL`, `1m BIKE`, `STOP AHEAD`, `SIGNAL AHEAD`, and `TTC 86` blades — paired with synchronized Toronto yellow overhead signals and clean, geometrically clipped intersections.
- **Full 3-Second Stop Enforcement:** Every stop sign and All-Way Stop holds a true 3-second stop at `0 km/h` behind the painted white bar before proceeding.

### Live Examiner Coaching & Study Tools
- **Live Scenario Coach:** Dynamic HUD card displaying the relevant Ontario sign badge and exact passing action for every upcoming sign, signal, or traffic hazard.
- **Road Markings Studio:** Expandable interactive Ontario pavement-marking diagrams with toggleable common Port Union fail-trap overlays.
- **Quiz Me Mode & Readiness Score:** Automatically pauses before high-fail exam traps with multiple-choice examiner decisions, detailed feedback, and saved readiness progress.
- **Voice Coach:** Optional spoken examiner cues via the Web Speech API.

---

## Keyboard Shortcuts

| Key | Action |
| :---: | :--- |
| `Space` | Play / Pause simulation |
| `←` / `→` | Jump to Previous / Next checkpoint |
| `V` | Cycle layout (`Split` → `FSD` → `Map`) |
| `R` | Open / Close Road Markings Studio |

---

## Getting Started

Requires [Bun](https://bun.sh) (v1.2+).

```bash
git clone https://github.com/Ayodeji0001/port-union-g2-sim.git
cd port-union-g2-sim
bun install
bun run dev
```

Open `http://localhost:5173` (or connect from your phone on the same Wi-Fi — Vite binds `--host` by default).

---

## Architecture & Verification

Simulation physics, route geometry, maneuver choreography, traffic rules, and persistence are strictly decoupled from Svelte UI components using **Effect-TS**:

```text
src/lib/
├── domain/       # Effect Schema models & typed Data.TaggedError definitions
├── data/         # Real Port Union OSM roads, buildings & Route A / B coordinates
├── engine/       # Pure simulation stepper, geo math, traffic, maneuvers, suspension & coach
├── three/        # Three.js world builder, clipped road markings, signs & vehicle rigs
├── services/     # Voice coach & localStorage progress persistence
└── components/   # Svelte 5 rune HUD, 3D canvas, MapLibre view & study overlays
```

Run the full verification suite (Biome lint, `svelte-check`, 41 Vitest unit & 20 Hz full-route collision/visibility audits, production build, and Playwright E2E across Desktop `1280×800` and Mobile `390×844`):

```bash
bun run verify
```

| Command | Purpose |
| :--- | :--- |
| `bun run lint` | Biome lint & formatting check |
| `bun run check` | `svelte-check` + strict TypeScript validation |
| `bun run test:unit` | Vitest unit tests + 20 Hz full-route traffic & geometry audits |
| `bun run build` | Production static SvelteKit build |
| `bun run test:e2e` | Playwright E2E suite (Desktop & Mobile viewports) |
