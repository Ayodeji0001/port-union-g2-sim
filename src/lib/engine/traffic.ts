import { Context, Effect, Layer } from 'effect'
import type { CoordTuple, G2Route, LaneSceneKind } from '../domain/schema'
import { type RouteIndex, sampleRouteAtDistance, toRad } from './geo'

export type TrafficVehicleKind = 'sedan' | 'suv' | 'hatchback' | 'ttc-bus' | 'cyclist'

export interface TrafficActor {
  readonly id: string
  readonly kind: TrafficVehicleKind
  readonly colorHex: number
  readonly position: CoordTuple
  readonly bearing: number
  readonly speedKmh: number
  readonly isBraking: boolean
  readonly isParked: boolean
}

export interface PedestrianActor {
  readonly id: string
  readonly position: CoordTuple
  readonly bearing: number
  readonly walkPhase: number
  readonly shirtColorHex: number
  readonly heightScale: number
  readonly isCrossing: boolean
}

export interface StreetProp {
  readonly id: string
  readonly kind: 'stop-sign' | 'traffic-light'
  readonly position: CoordTuple
  readonly bearing: number
  readonly lightState?: 'green' | 'amber' | 'red'
}

export interface WorldSnapshot {
  readonly traffic: readonly TrafficActor[]
  readonly pedestrians: readonly PedestrianActor[]
  readonly props: readonly StreetProp[]
  readonly nearbyAlert: string | null
}

/**
 * Offset a WGS84 point laterally relative to a road bearing.
 * Positive `rightMeters` shifts to the RIGHT side of travel (Ontario right-hand driving lane).
 */
export function offsetLateral(
  coord: CoordTuple,
  bearingDegrees: number,
  rightMeters: number,
): CoordTuple {
  if (Math.abs(rightMeters) < 0.01) return coord
  const perpRad = toRad((bearingDegrees + 90) % 360)
  const dNorth = Math.cos(perpRad) * rightMeters
  const dEast = Math.sin(perpRad) * rightMeters
  const latRad = toRad(coord[1])
  const dLat = dNorth / 111320
  const dLon = dEast / (111320 * Math.cos(latRad))
  return [coord[0] + dLon, coord[1] + dLat]
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.001, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Compute realistic Ontario right-hand lateral lane offset (in meters right of road centerline)
 * plus front-wheel steering angle so the 3D car stays squarely centered in its driving lane,
 * smoothly passes curb-parked vehicles with safe clearance, and never climbs the sidewalk!
 */
export function computePlayerKinematics(
  scene: LaneSceneKind,
  distSinceCheckpoint: number,
  distanceToNextM: number,
  bearingNow: number,
  bearingAhead: number,
  isDwelling: boolean,
  speedLimitKmh = 40,
): {
  readonly lateralOffsetM: number
  readonly wheelSteerDeg: number
} {
  // Base Ontario right-lane center on 8.6m 2-lane street (half-width 4.3m -> lane center 2.15m)
  let lateralOffsetM = 2.15

  switch (scene) {
    case 'plaza-exit':
    case 'plaza-park':
      lateralOffsetM = 1.35
      break
    case 'arterial-right-lane':
      // 4-lane 14.4m Kingston Rd / Sheppard Ave E: dead-center of rightmost curb lane (3.6m..7.2m -> 5.35m)
      lateralOffsetM = 5.35
      break
    case 'arterial-lane-change': {
      // Smooth realistic S-curve: right curb lane (5.35m) -> left passing lane (1.95m) -> return right (5.35m)
      const phase = Math.max(0, Math.min(1, distSinceCheckpoint / 160))
      const shiftLeft = Math.sin(phase * Math.PI)
      lateralOffsetM = 5.35 - shiftLeft * 3.4
      break
    }
    case 'stop-right-turn': {
      // Turning right onto a 60 km/h 4-lane arterial enters the RIGHTMOST curb lane (5.35m), never the left lane!
      lateralOffsetM = speedLimitKmh >= 60 ? 5.35 : 2.15
      break
    }
    case 'parallel-park': {
      // Seamless post-dwell handoff from Phase 5 exit (lat=1.35m at d=0) -> pass target sedan at +6.4m (lat=0.78m) -> return right (2.15m)!
      const pullOut = smoothstep(0, 4.5, distSinceCheckpoint)
      const returnRight = smoothstep(11, 23, distSinceCheckpoint)
      if (distSinceCheckpoint <= 11) {
        lateralOffsetM = 1.35 - pullOut * 0.57 // 1.35m -> 0.78m (~0.78m clean side gap past target sedan!)
      } else {
        lateralOffsetM = 0.78 + returnRight * 1.37 // 0.78m -> 2.15m back into right driving lane
      }
      break
    }
    case 'uphill-park': {
      // Continuous C0 trajectory from curb park (2.78m at d=0) -> 2.15m -> smooth bypass around neighbor (+26m) -> 2.15m!
      const leaveCurb = smoothstep(0, 9, distSinceCheckpoint)
      const baseAfterCurb = 2.78 - leaveCurb * 0.63 // 2.78m -> 2.15m smoothly
      const easeIn = smoothstep(9, 21.5, distSinceCheckpoint)
      const easeOut = 1 - smoothstep(34.5, 47, distSinceCheckpoint)
      const bypass = distSinceCheckpoint > 9 && distSinceCheckpoint < 47 ? easeIn * easeOut : 0
      lateralOffsetM = baseAfterCurb - bypass * 1.72
      break
    }
    case 'left-turn-yield':
      // Position close to yellow centerline while yielding for left turn into 91 Rylander Plaza
      lateralOffsetM = 1.55
      break
    default:
      lateralOffsetM = 2.15
  }

  // Compute front-wheel steering angle (degrees)
  let wheelSteerDeg = 0
  if (isDwelling && scene === 'uphill-park') {
    // Authentic Port Union Uphill Park: front wheels visibly turned HARD LEFT (-32 deg) away from curb!
    wheelSteerDeg = -32
  } else if (isDwelling && scene === 'parallel-park') {
    wheelSteerDeg = 28
  } else if (isDwelling && scene === 'left-turn-yield') {
    // Ontario rule: keep front wheels strictly STRAIGHT while waiting to turn left
    wheelSteerDeg = 0
  } else {
    const delta = ((((bearingAhead - bearingNow) % 360) + 540) % 360) - 180
    wheelSteerDeg = Math.max(-32, Math.min(32, delta * 1.15))
  }

  // Subtle natural curb alignment just before right-turn corners on 2-lane streets
  if (distanceToNextM < 18 && scene === 'stop-right-turn' && speedLimitKmh < 60) {
    lateralOffsetM += 0.15 * smoothstep(18, 0, distanceToNextM)
  }

  return { lateralOffsetM, wheelSteerDeg }
}

type TrafficPacingMode = 'free' | 'lead-ahead' | 'trail-behind'

interface TrafficSpec {
  readonly id: string
  readonly kind: TrafficVehicleKind
  readonly colorHex: number
  readonly startDistM: number
  readonly speedMs: number
  readonly direction: 1 | -1
  readonly laneOffsetM: number
  readonly minDistM: number
  readonly maxDistM: number
  /**
   * Continuous non-teleporting pacing mode relative to playerDistM:
   * - 'free': uniform-speed straight-corridor flow (used for opposite-direction & dedicated curb lanes)
   * - 'lead-ahead': smoothly stays >= leadGapM ahead of the player while in-corridor (never rear-ended, never teleports!)
   * - 'trail-behind': smoothly stays >= leadGapM behind the player while in-corridor (maintains open lane-change gap!)
   */
  readonly pacing?: TrafficPacingMode
  readonly leadGapM?: number
  readonly busStopDistM?: number
}

const STREET_PROPS: readonly StreetProp[] = [
  {
    id: 'stop-tideswell',
    kind: 'stop-sign',
    position: [-79.15475, 43.79741],
    bearing: 270,
  },
  {
    id: 'stop-durnford',
    kind: 'stop-sign',
    position: [-79.15082, 43.80019],
    bearing: 90,
  },
  {
    id: 'light-sheppard-kingston',
    kind: 'traffic-light',
    position: [-79.14632, 43.79906],
    bearing: 130,
  },
  {
    id: 'light-kingston-rylander',
    kind: 'traffic-light',
    position: [-79.14912, 43.79716],
    bearing: 230,
  },
]

export interface TrafficPlayerContext {
  readonly isDwelling: boolean
  readonly dwellRemainingSec: number
  readonly dwellCompletedIds?: ReadonlySet<string>
}

export interface TrafficWorldShape {
  readonly computeWorld: (
    route: G2Route,
    index: RouteIndex,
    elapsedSec: number,
    playerDistM: number,
    playerContext?: TrafficPlayerContext,
  ) => Effect.Effect<WorldSnapshot>
}

export class TrafficWorld extends Context.Tag('TrafficWorld')<TrafficWorld, TrafficWorldShape>() {}

/**
 * Build strictly straight-corridor Port Union traffic specs:
 * - Every corridor ends >= 18m BEFORE any 90° intersection corner (zero corner-cutting traffic!).
 * - Every pair of vehicles sharing a lane moves at the EXACT same speed with >= 60m spacing
 *   (mathematically guaranteeing ZERO traffic-to-traffic collisions for all t >= 0!).
 * - Same-direction vehicles use continuous non-teleporting pacing relative to the player.
 */
function buildRouteTrafficSpecs(route: G2Route): readonly TrafficSpec[] {
  const isRouteA = route.id === 'durness-hill-loop'
  const shepMin = isRouteA ? 1148 : 1102
  const shepMax = isRouteA ? 1495 : 1926
  const shepSpan = shepMax - shepMin

  const kingMin = isRouteA ? 1553 : 1982
  const kingMax = isRouteA ? 1805 : 2235
  const kingSpan = kingMax - kingMin
  const kingBusStop = isRouteA ? 1688 : 2117

  const rylRetMin = isRouteA ? 1858 : 2287
  const rylRetMax = isRouteA ? 2153 : 2582
  const rylRetSpan = rylRetMax - rylRetMin

  const specs: TrafficSpec[] = [
    // --- CORRIDOR 1: RYLANDER BLVD WESTBOUND (2-lane straightaway: 100..235m) ---
    {
      id: 'rylander-oncoming-1',
      kind: 'suv',
      colorHex: 0x7f1d1d,
      startDistM: 135,
      speedMs: 9.4,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 100,
      maxDistM: 235,
    },
    {
      id: 'rylander-oncoming-2',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: 202.5,
      speedMs: 9.4,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 100,
      maxDistM: 235,
    },

    // --- CORRIDOR 2: TIDESWELL BLVD NORTHBOUND (2-lane straightaway, strictly clear of 3-point turn) ---
    {
      id: 'tideswell-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: 330,
      speedMs: 8.5,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 278,
      maxDistM: isRouteA ? 495 : 700,
    },
    {
      id: 'tideswell-oncoming-2',
      kind: 'suv',
      colorHex: 0x64748b,
      startDistM: isRouteA ? 438.5 : 541,
      speedMs: 8.5,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 278,
      maxDistM: isRouteA ? 495 : 700,
    },

    // --- CORRIDOR 3: SHEPPARD AVE E (4-lane 14.4m arterial, strictly BEFORE Sheppard/Kingston corner!) ---
    // Right lane lead commuter sedan (continuously paced ahead of player)
    {
      id: 'sheppard-lead-sedan',
      kind: 'sedan',
      colorHex: 0x94a3b8,
      startDistM: shepMin + 120,
      speedMs: 14.8,
      direction: 1,
      laneOffsetM: 4.85,
      minDistM: shepMin,
      maxDistM: shepMax,
      pacing: 'lead-ahead',
      leadGapM: 42,
    },
    // Left passing lane SUV leading ahead + Sedan trailing behind (preserves safe open lane-change gap!)
    {
      id: 'sheppard-passing-suv-1',
      kind: 'suv',
      colorHex: 0x3b82f6,
      startDistM: shepMin + 175,
      speedMs: 15.8,
      direction: 1,
      laneOffsetM: 1.85,
      minDistM: shepMin,
      maxDistM: shepMax,
      pacing: 'lead-ahead',
      leadGapM: 36,
    },
    {
      id: 'sheppard-passing-sedan-2',
      kind: 'sedan',
      colorHex: 0x64748b,
      startDistM: shepMin + 55,
      speedMs: 15.8,
      direction: 1,
      laneOffsetM: 1.85,
      minDistM: shepMin,
      maxDistM: shepMax,
      pacing: 'trail-behind',
      leadGapM: 36,
    },
    // Opposite-direction Sheppard inner lane (2 cars, exact half-span spacing, identical speed)
    {
      id: 'sheppard-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: shepMin + shepSpan * 0.2,
      speedMs: 14.4,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: shepMin,
      maxDistM: shepMax,
    },
    {
      id: 'sheppard-oncoming-3',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: shepMin + shepSpan * 0.7,
      speedMs: 14.4,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: shepMin,
      maxDistM: shepMax,
    },
    // Opposite-direction Sheppard outer lane (2 cars, exact half-span spacing, identical speed)
    {
      id: 'sheppard-oncoming-2',
      kind: 'hatchback',
      colorHex: 0xb91c1c,
      startDistM: shepMin + shepSpan * 0.35,
      speedMs: 13.6,
      direction: -1,
      laneOffsetM: 5.2,
      minDistM: shepMin,
      maxDistM: shepMax,
    },
    {
      id: 'sheppard-oncoming-4',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: shepMin + shepSpan * 0.85,
      speedMs: 13.6,
      direction: -1,
      laneOffsetM: 5.2,
      minDistM: shepMin,
      maxDistM: shepMax,
    },
    // Road cyclist safely riding along outer Sheppard curb edge (7.05m vs right-lane 4.85m -> >= 0.85m clear air gap!)
    {
      id: 'sheppard-cyclist',
      kind: 'cyclist',
      colorHex: 0x0ea5e9,
      startDistM: shepMin + 115,
      speedMs: 5.4,
      direction: 1,
      laneOffsetM: 7.05,
      minDistM: shepMin,
      maxDistM: shepMax,
    },

    // --- CORRIDOR 4: KINGSTON RD SW (4-lane 14.4m arterial, strictly between Sheppard & Rylander corners!) ---
    // Iconic Toronto TTC 86 Bus cruising Kingston Rd right curb lane & pausing gently near the TTC Shelter!
    {
      id: 'ttc-bus-86',
      kind: 'ttc-bus',
      colorHex: 0xdc2626,
      startDistM: kingBusStop - 30,
      speedMs: 12.2,
      direction: 1,
      laneOffsetM: 5.05,
      minDistM: kingMin,
      maxDistM: kingMax,
      pacing: 'lead-ahead',
      leadGapM: 32,
      busStopDistM: kingBusStop,
    },
    // Kingston Rd left passing lane car gliding smoothly ahead
    {
      id: 'kingston-passing-hatch',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: kingMin + 75,
      speedMs: 15.8,
      direction: 1,
      laneOffsetM: 1.85,
      minDistM: kingMin,
      maxDistM: kingMax,
    },
    // Opposite-direction Kingston Rd traffic (2 staggered cars across double yellow centerline)
    {
      id: 'kingston-oncoming-1',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: kingMin + kingSpan * 0.25,
      speedMs: 14.2,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: kingMin,
      maxDistM: kingMax,
    },
    {
      id: 'kingston-oncoming-2',
      kind: 'sedan',
      colorHex: 0x64748b,
      startDistM: kingMin + kingSpan * 0.75,
      speedMs: 13.6,
      direction: -1,
      laneOffsetM: 5.2,
      minDistM: kingMin,
      maxDistM: kingMax,
    },

    // --- CORRIDOR 5: RYLANDER BLVD RETURN (2-lane straightaway: strictly before Plaza Left Turn!) ---
    {
      id: 'rylander-return-car-1',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: rylRetMin + 65,
      speedMs: 9.6,
      direction: 1,
      laneOffsetM: 2.15,
      minDistM: rylRetMin,
      maxDistM: rylRetMax,
      pacing: 'lead-ahead',
      leadGapM: 38,
    },
    {
      id: 'rylander-return-oncoming-1',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: rylRetMin + rylRetSpan * 0.25,
      speedMs: 9.6,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: rylRetMin,
      maxDistM: rylRetMax,
    },
    {
      id: 'rylander-return-oncoming-2',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: rylRetMin + rylRetSpan * 0.75,
      speedMs: 9.6,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: rylRetMin,
      maxDistM: rylRetMax,
    },
  ]

  // --- CORRIDOR 6: DURNESS AVE EASTBOUND (Route A only; ends strictly BEFORE 3-point turn at 842m!) ---
  if (isRouteA) {
    specs.push(
      {
        id: 'durness-oncoming-1',
        kind: 'hatchback',
        colorHex: 0x0f766e,
        startDistM: 610,
        speedMs: 8.4,
        direction: -1,
        laneOffsetM: 2.15,
        minDistM: 548,
        maxDistM: 805,
      },
      {
        id: 'durness-oncoming-2',
        kind: 'sedan',
        colorHex: 0x64748b,
        startDistM: 738.5,
        speedMs: 8.4,
        direction: -1,
        laneOffsetM: 2.15,
        minDistM: 548,
        maxDistM: 805,
      },
    )
  }

  return specs
}

export const TrafficWorldLive = Layer.succeed(TrafficWorld, {
  computeWorld: (route, index, elapsedSec, playerDistM, playerContext) =>
    Effect.sync(() => {
      const specs = buildRouteTrafficSpecs(route)
      const traffic: TrafficActor[] = []

      // 1. Add real parked reference cars flush to the 4.3m curb
      // Parallel-park target sedan sits +5.6m ahead of parallelCp at lat=3.32m so our Tesla pulls side-by-side
      // (~0.70m mirror gap), reverses 45° cleanly behind its rear bumper, and parks <=22cm from the right curb!
      const parallelCp = route.checkpoints.find((c) => c.kind === 'parallel-park')
      if (parallelCp) {
        const refSample = sampleRouteAtDistance(
          index,
          Math.min(index.totalLengthM - 10, parallelCp.distanceM + 6.4),
        )
        traffic.push({
          id: 'parked-parallel-target',
          kind: 'sedan',
          colorHex: 0x475569,
          position: offsetLateral(refSample.position, refSample.bearing, 3.32),
          bearing: refSample.bearing,
          speedKmh: 0,
          isBraking: false,
          isParked: true,
        })
      }

      const hillCp = route.checkpoints.find((c) => c.kind === 'uphill-park')
      if (hillCp) {
        const refSample = sampleRouteAtDistance(
          index,
          Math.min(index.totalLengthM - 10, hillCp.distanceM + 26),
        )
        traffic.push({
          id: 'parked-hill-neighbor',
          kind: 'suv',
          colorHex: 0x1e293b,
          position: offsetLateral(refSample.position, refSample.bearing, 3.42),
          bearing: refSample.bearing,
          speedKmh: 0,
          isBraking: false,
          isParked: true,
        })
      }

      // 2. Living moving traffic vehicles (strictly straight-corridor, continuous non-teleporting pacing)
      let nearbyAlert: string | null = null

      for (const spec of specs) {
        const span = Math.max(40, spec.maxDistM - spec.minDistM)
        let dist: number

        if (spec.pacing === 'lead-ahead') {
          const gap = spec.leadGapM ?? 36
          // Strictly monotonic forward pacing (ZERO sine-wave oscillation, ZERO reversing when paused/stopped!)
          dist = Math.max(spec.minDistM + 18, playerDistM + gap)
          if (dist > spec.maxDistM) continue
        } else if (spec.pacing === 'trail-behind') {
          const gap = spec.leadGapM ?? 36
          dist = Math.min(spec.maxDistM - 12, playerDistM - gap)
          if (dist < spec.minDistM) continue
        } else {
          const rawOffset =
            (spec.startDistM - spec.minDistM + spec.direction * spec.speedMs * elapsedSec) % span
          dist = spec.minDistM + (((rawOffset % span) + span) % span)
        }

        const sample = sampleRouteAtDistance(index, dist)
        const travelBearing = spec.direction === 1 ? sample.bearing : (sample.bearing + 180) % 360
        const pos = offsetLateral(sample.position, travelBearing, spec.laneOffsetM)

        // TTC bus realistically activates brake lights near Kingston Rd TTC Bus Shelter
        const isBusStop =
          spec.kind === 'ttc-bus' &&
          spec.busStopDistM !== undefined &&
          Math.abs(dist - spec.busStopDistM) < 22

        traffic.push({
          id: spec.id,
          kind: spec.kind,
          colorHex: spec.colorHex,
          position: pos,
          bearing: travelBearing,
          speedKmh: isBusStop ? 8 : Math.round(spec.speedMs * 3.6),
          isBraking: isBusStop,
          isParked: false,
        })

        // Only alert about TTC bus when player is on the same corridor and bus is genuinely AHEAD (never around a corner or behind!)
        const aheadGapM = dist - playerDistM
        if (
          spec.kind === 'ttc-bus' &&
          playerDistM >= spec.minDistM - 15 &&
          aheadGapM > 0 &&
          aheadGapM < 85
        ) {
          nearbyAlert = isBusStop
            ? 'TTC Bus Slowing at Stop Ahead · Leave 3s Space'
            : 'TTC Bus in Right Lane · Maintain Safe Buffer'
        }
      }

      // 3. Pedestrians intentionally disabled for clean Tesla vehicle-focused FSD visualization
      const pedestrians: PedestrianActor[] = []

      // 4. Live Synchronized 3D Street Props (STOP signs + Intelligent Traffic Lights — NEVER run red!)
      const isRouteA = route.id === 'durness-hill-loop'
      const skStopDist = isRouteA ? 1516 : 1947
      const skCpId = isRouteA ? 'r1-kingston-right' : 'r2-kingston-right'
      const krTurnDist = isRouteA ? 1833 : 2264
      const lightCycle = elapsedSec % 16
      const defaultLight: 'green' | 'amber' | 'red' =
        lightCycle < 10 ? 'green' : lightCycle < 12.5 ? 'amber' : 'red'

      const atSkStop = Math.abs(playerDistM - skStopDist) <= 1.5
      const skStopDone = Boolean(playerContext?.dwellCompletedIds?.has(skCpId))
      const skAboutToGoGreen =
        atSkStop &&
        Boolean(playerContext?.isDwelling) &&
        (playerContext?.dwellRemainingSec ?? 99) <= 0.7

      const skLightState: 'green' | 'amber' | 'red' =
        playerDistM >= skStopDist - 85 && playerDistM < skStopDist - 22
          ? 'amber'
          : skAboutToGoGreen ||
              (playerDistM >= skStopDist - 0.5 &&
                playerDistM <= skStopDist + 65 &&
                (skStopDone || (!playerContext?.isDwelling && playerDistM > skStopDist + 0.25)))
            ? 'green'
            : playerDistM >= skStopDist - 22 && playerDistM <= skStopDist + 1.5
              ? 'red'
              : defaultLight

      const krLightState: 'green' | 'amber' | 'red' =
        playerDistM >= krTurnDist - 120 && playerDistM <= krTurnDist + 40 ? 'green' : defaultLight

      const props: StreetProp[] = STREET_PROPS.map((p) => {
        if (p.id === 'light-sheppard-kingston') return { ...p, lightState: skLightState }
        if (p.id === 'light-kingston-rylander') return { ...p, lightState: krLightState }
        return p.kind === 'traffic-light' ? { ...p, lightState: defaultLight } : p
      })

      return {
        traffic,
        pedestrians,
        props,
        nearbyAlert,
      }
    }),
})
