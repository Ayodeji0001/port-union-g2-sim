import { Context, Effect, Layer } from 'effect'
import type { CoordTuple, G2Route, LaneSceneKind } from '../domain/schema'
import { computeRouteRoadFurniture } from '../three/worldLayout'
import { bearingDeg, type RouteIndex, sampleRouteAtDistance, toRad } from './geo'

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

interface CrosswalkSpec {
  readonly id: string
  readonly start: CoordTuple
  readonly end: CoordTuple
  readonly shirtColorHex: number
  readonly heightScale: number
  readonly cycleSec: number
  readonly phaseOffset: number
}

const PED_STYLES: readonly {
  readonly shirtColorHex: number
  readonly heightScale: number
  readonly cycleSec: number
  readonly phaseOffset: number
}[] = [
  { shirtColorHex: 0xdc2626, heightScale: 0.94, cycleSec: 15, phaseOffset: 0.14 },
  { shirtColorHex: 0x0284c7, heightScale: 1.02, cycleSec: 17, phaseOffset: 0.48 },
  { shirtColorHex: 0x15803d, heightScale: 0.89, cycleSec: 16, phaseOffset: 0.72 },
  { shirtColorHex: 0xd97706, heightScale: 0.98, cycleSec: 19, phaseOffset: 0.28 },
  { shirtColorHex: 0x7c3aed, heightScale: 0.92, cycleSec: 21, phaseOffset: 0.61 },
  { shirtColorHex: 0x0f766e, heightScale: 1.04, cycleSec: 18, phaseOffset: 0.84 },
]

/**
 * Derive EVERY crosswalk pedestrian path directly from the exact painted zebra crosswalks in
 * `computeRouteRoadFurniture()`, guaranteeing 100% curb-to-curb crossing with ZERO lawn/yard walkers!
 */
let cachedCrosswalkSpecs: readonly CrosswalkSpec[] | null = null
function getCrosswalkSpecs(): readonly CrosswalkSpec[] {
  if (cachedCrosswalkSpecs) return cachedCrosswalkSpecs
  const furniture = computeRouteRoadFurniture()
  const targetIds = [
    'cw-plaza-exit',
    'cw-rylander-tideswell',
    'cw-durness-durnford',
    'cw-durnford-sheppard',
    'cw-sheppard-kingston',
    'cw-kingston-rylander',
  ]
  const out: CrosswalkSpec[] = []
  for (let i = 0; i < targetIds.length; i++) {
    const cw = furniture.crosswalks.find((c) => c.id === targetIds[i])
    if (!cw) continue
    const halfSpan = cw.roadWidth / 2 + 0.85
    const style = PED_STYLES[i % PED_STYLES.length]
    out.push({
      id: `ped-${cw.id.replace(/^cw-/, '')}`,
      start: offsetLateral(cw.coord, cw.bearingDeg, -halfSpan),
      end: offsetLateral(cw.coord, cw.bearingDeg, halfSpan),
      shirtColorHex: style.shirtColorHex,
      heightScale: style.heightScale,
      cycleSec: style.cycleSec,
      phaseOffset: style.phaseOffset,
    })
  }
  cachedCrosswalkSpecs = out
  return out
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
    // Iconic Red & White Toronto TTC Bus cruising Sheppard Ave E -> Kingston Rd in the right curb lane
    {
      id: 'ttc-bus-86',
      kind: 'ttc-bus',
      colorHex: 0xdc2626,
      startDistM: arterialStart + 260,
      speedMs: 11.2,
      direction: 1,
      laneOffsetM: 5.5,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Fast arterial SUV in adjacent left passing lane on Sheppard / Kingston
    {
      id: 'arterial-suv-1',
      kind: 'suv',
      colorHex: 0x3b82f6,
      startDistM: arterialStart + 120,
      speedMs: 15.8,
      direction: 1,
      laneOffsetM: 2.8,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Oncoming arterial traffic in opposite westbound lanes (cleanly left of yellow centerline!)
    {
      id: 'arterial-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: arterialEnd - 90,
      speedMs: 15.2,
      direction: -1,
      laneOffsetM: 2.2,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    {
      id: 'arterial-oncoming-2',
      kind: 'hatchback',
      colorHex: 0xb91c1c,
      startDistM: arterialStart + 380,
      speedMs: 14.0,
      direction: -1,
      laneOffsetM: 2.4,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Oncoming local traffic on Rylander Blvd (yield check when exiting/entering plaza!)
    {
      id: 'rylander-oncoming',
      kind: 'suv',
      colorHex: 0x7f1d1d,
      startDistM: 220,
      speedMs: 9.8,
      direction: -1,
      laneOffsetM: 2.2,
      minDistM: 92,
      maxDistM: 255,
    },
    // Residential oncoming car on Tideswell / Durness
    {
      id: 'residential-oncoming',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: 640,
      speedMs: 8.6,
      direction: -1,
      laneOffsetM: 2.1,
      minDistM: 275,
      maxDistM: Math.min(920, totalLen - 150),
    },
    // Cyclist riding along Sheppard Ave E / Kingston Rd curb edge (Ontario 1-metre passing law!)
    {
      id: 'sheppard-cyclist',
      kind: 'cyclist',
      colorHex: 0x0ea5e9,
      startDistM: arterialStart + 185,
      speedMs: 5.4,
      direction: 1,
      laneOffsetM: 6.45,
      minDistM: arterialStart,
      maxDistM: arterialEnd,
    },
    // Rylander return traffic ahead
    {
      id: 'rylander-return-car',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: Math.max(arterialEnd + 60, totalLen - 380),
      speedMs: 9.4,
      direction: 1,
      laneOffsetM: 2.0,
      minDistM: Math.max(arterialEnd + 15, totalLen - 430),
      maxDistM: totalLen - 105,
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

        // Prevent same-direction vehicle from spawning/colliding directly inside player car
        if (spec.direction === 1 && Math.abs(dist - playerDistM) < 22 && spec.laneOffsetM > 3) {
          dist = Math.min(spec.maxDistM, playerDistM + 34)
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

      // 3. Animated 3D Pedestrians walking strictly curb-to-curb across Port Union crosswalks
      const pedestrians: PedestrianActor[] = getCrosswalkSpecs().map((cw) => {
        const cyclePos = (((elapsedSec / cw.cycleSec + cw.phaseOffset) % 1) + 1) % 1
        // Smooth ping-pong crossing with brief curb pause
        const goingForward = cyclePos < 0.5
        const t = goingForward ? cyclePos * 2 : (1 - cyclePos) * 2
        const eased = t < 0.1 ? 0 : t > 0.9 ? 1 : (t - 0.1) / 0.8
        const pos: CoordTuple = [
          cw.start[0] + (cw.end[0] - cw.start[0]) * eased,
          cw.start[1] + (cw.end[1] - cw.start[1]) * eased,
        ]
        const brg = goingForward ? bearingDeg(cw.start, cw.end) : bearingDeg(cw.end, cw.start)
        const isCrossing = eased > 0.05 && eased < 0.95
        return {
          id: cw.id,
          position: pos,
          bearing: brg,
          walkPhase: elapsedSec * 6.5,
          shirtColorHex: cw.shirtColorHex,
          heightScale: cw.heightScale,
          isCrossing,
        }
      })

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
