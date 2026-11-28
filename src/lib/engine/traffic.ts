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
      if (isDwelling) {
        // Pull neatly within 30cm of the 4.3m curb without climbing the concrete sidewalk (car half-width 0.95m)
        lateralOffsetM = 2.78
      } else {
        // Pull cleanly around the curb-parked target vehicle (+9m ahead at 3.35m) with >=2.3m center clearance!
        const bypass =
          distSinceCheckpoint > 0 && distSinceCheckpoint < 22
            ? Math.sin((distSinceCheckpoint / 22) * Math.PI)
            : 0
        lateralOffsetM = 2.15 - bypass * 1.15
      }
      break
    }
    case 'uphill-park': {
      if (isDwelling) {
        lateralOffsetM = 2.78
      } else {
        // Safely pass the curb-parked neighbor vehicle (+26m ahead at 3.35m) with >=2.3m center clearance!
        const bypass =
          distSinceCheckpoint > 14 && distSinceCheckpoint < 38
            ? Math.sin(((distSinceCheckpoint - 14) / 24) * Math.PI)
            : 0
        lateralOffsetM = 2.15 - bypass * 1.15
      }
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

export interface TrafficWorldShape {
  readonly computeWorld: (
    route: G2Route,
    index: RouteIndex,
    elapsedSec: number,
    playerDistM: number,
  ) => Effect.Effect<WorldSnapshot>
}

export class TrafficWorld extends Context.Tag('TrafficWorld')<TrafficWorld, TrafficWorldShape>() {}

function buildRouteTrafficSpecs(route: G2Route, totalLen: number): readonly TrafficSpec[] {
  const isRouteA = route.id === 'durness-hill-loop'
  const arterialStart = isRouteA ? 1030 : 985
  const arterialEnd = isRouteA ? 1720 : 2155

  return [
    // --- SHEPPARD AVE E & KINGSTON RD (4-lane arterial: rich Tesla FSD surrounding traffic!) ---
    // Iconic Toronto TTC 86 Bus cruising right curb lane
    {
      id: 'ttc-bus-86',
      kind: 'ttc-bus',
      colorHex: 0xdc2626,
      startDistM: arterialStart + 260,
      speedMs: 11.2,
      direction: 1,
      laneOffsetM: 5.35,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Lead commuter sedan cruising right lane ahead on Sheppard / Kingston
    {
      id: 'arterial-lead-sedan',
      kind: 'sedan',
      colorHex: 0x94a3b8,
      startDistM: arterialStart + 420,
      speedMs: 14.5,
      direction: 1,
      laneOffsetM: 5.35,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Adjacent left-lane passing SUVs & sedans gliding smoothly past you!
    {
      id: 'arterial-passing-suv-1',
      kind: 'suv',
      colorHex: 0x3b82f6,
      startDistM: arterialStart + 155,
      speedMs: 16.4,
      direction: 1,
      laneOffsetM: 1.95,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-passing-sedan-2',
      kind: 'sedan',
      colorHex: 0x64748b,
      startDistM: arterialStart + 365,
      speedMs: 15.8,
      direction: 1,
      laneOffsetM: 1.95,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-passing-hatch-3',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: arterialStart + 560,
      speedMs: 16.1,
      direction: 1,
      laneOffsetM: 1.95,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Opposite-direction arterial traffic across double yellow centerline (4 staggered vehicles!)
    {
      id: 'arterial-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: arterialStart + 110,
      speedMs: 15.2,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-oncoming-2',
      kind: 'hatchback',
      colorHex: 0xb91c1c,
      startDistM: arterialStart + 250,
      speedMs: 13.8,
      direction: -1,
      laneOffsetM: 5.2,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-oncoming-3',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: arterialStart + 430,
      speedMs: 15.5,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-oncoming-4',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: arterialStart + 600,
      speedMs: 14.6,
      direction: -1,
      laneOffsetM: 5.2,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Road cyclist riding along Kingston / Sheppard curb edge (Ontario 1-metre passing law!)
    {
      id: 'sheppard-cyclist',
      kind: 'cyclist',
      colorHex: 0x0ea5e9,
      startDistM: arterialStart + 195,
      speedMs: 5.4,
      direction: 1,
      laneOffsetM: 6.45,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },

    // --- RYLANDER BLVD (Departure & Return traffic visible right as you exit plaza!) ---
    {
      id: 'rylander-oncoming-1',
      kind: 'suv',
      colorHex: 0x7f1d1d,
      startDistM: 145,
      speedMs: 9.8,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 88,
      maxDistM: 245,
    },
    {
      id: 'rylander-oncoming-2',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: 225,
      speedMs: 9.2,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 88,
      maxDistM: 245,
    },
    {
      id: 'rylander-return-car-1',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: Math.max(arterialEnd + 65, totalLen - 375),
      speedMs: 9.4,
      direction: 1,
      laneOffsetM: 2.15,
      minDistM: Math.max(arterialEnd + 15, totalLen - 430),
      maxDistM: totalLen - 105,
    },
    {
      id: 'rylander-return-oncoming',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: Math.max(arterialEnd + 120, totalLen - 260),
      speedMs: 9.6,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: Math.max(arterialEnd + 15, totalLen - 430),
      maxDistM: totalLen - 105,
    },

    // --- TIDESWELL BLVD & DURNESS AVE (Residential neighborhood traffic) ---
    {
      id: 'residential-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: 420,
      speedMs: 8.6,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 270,
      maxDistM: Math.min(925, totalLen - 150),
    },
    {
      id: 'residential-oncoming-2',
      kind: 'suv',
      colorHex: 0x64748b,
      startDistM: 760,
      speedMs: 8.4,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: 270,
      maxDistM: Math.min(925, totalLen - 150),
    },
  ]
}

export const TrafficWorldLive = Layer.succeed(TrafficWorld, {
  computeWorld: (route, index, elapsedSec, playerDistM) =>
    Effect.sync(() => {
      const specs = buildRouteTrafficSpecs(route, index.totalLengthM)
      const traffic: TrafficActor[] = []

      // 1. Add real parked reference cars flush to the 4.3m curb (3.35m center)
      const parallelCp = route.checkpoints.find((c) => c.kind === 'parallel-park')
      if (parallelCp) {
        const refSample = sampleRouteAtDistance(
          index,
          Math.min(index.totalLengthM - 10, parallelCp.distanceM + 9),
        )
        traffic.push({
          id: 'parked-parallel-target',
          kind: 'sedan',
          colorHex: 0x475569,
          position: offsetLateral(refSample.position, refSample.bearing, 3.35),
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
          position: offsetLateral(refSample.position, refSample.bearing, 3.35),
          bearing: refSample.bearing,
          speedKmh: 0,
          isBraking: false,
          isParked: true,
        })
      }

      // 2. Living moving traffic vehicles
      let nearbyAlert: string | null = null

      for (const spec of specs) {
        const span = Math.max(40, spec.maxDistM - spec.minDistM)
        const rawOffset =
          (spec.startDistM - spec.minDistM + spec.direction * spec.speedMs * elapsedSec) % span
        const wrapped = ((rawOffset % span) + span) % span
        let dist = spec.minDistM + wrapped

        // Prevent same-direction vehicle in the player's lane from spawning/colliding inside player car
        if (spec.direction === 1 && Math.abs(dist - playerDistM) < 26 && spec.laneOffsetM > 2.0) {
          dist = Math.min(spec.maxDistM, playerDistM + 36)
        }

        const sample = sampleRouteAtDistance(index, dist)
        const travelBearing = spec.direction === 1 ? sample.bearing : (sample.bearing + 180) % 360
        const pos = offsetLateral(sample.position, travelBearing, spec.laneOffsetM)

        // TTC bus realistically pauses briefly near mid-Kingston Rd stop
        const isBusStop = spec.kind === 'ttc-bus' && Math.abs(dist - (spec.maxDistM - 135)) < 16

        traffic.push({
          id: spec.id,
          kind: spec.kind,
          colorHex: spec.colorHex,
          position: pos,
          bearing: travelBearing,
          speedKmh: isBusStop ? 0 : Math.round(spec.speedMs * 3.6),
          isBraking: isBusStop,
          isParked: false,
        })

        // Only alert about TTC bus when it is genuinely AHEAD of the player (never behind!)
        const aheadGapM = dist - playerDistM
        if (spec.kind === 'ttc-bus' && aheadGapM > 0 && aheadGapM < 75) {
          nearbyAlert = isBusStop
            ? 'TTC Bus Stopped Ahead · Leave 3s Space'
            : 'TTC Bus in Right Lane · Maintain Safe Buffer'
        }
      }

      // 3. Pedestrians intentionally disabled for clean Tesla vehicle-focused FSD visualization
      const pedestrians: PedestrianActor[] = []

      // 4. Live 3D Street Props (STOP signs + cycling Traffic Lights)
      const lightCycle = elapsedSec % 16
      const lightState: 'green' | 'amber' | 'red' =
        lightCycle < 10 ? 'green' : lightCycle < 12.5 ? 'amber' : 'red'

      const props: StreetProp[] = STREET_PROPS.map((p) =>
        p.kind === 'traffic-light' ? { ...p, lightState } : p,
      )

      return {
        traffic,
        pedestrians,
        props,
        nearbyAlert,
      }
    }),
})
