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
  readonly signal?: 'none' | 'left' | 'right'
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

interface ExtendedCorridorSpec {
  readonly id: string
  readonly kind: TrafficVehicleKind
  readonly colorHex: number
  readonly startDistM: number
  readonly speedMs: number
  readonly direction: 1 | -1
  readonly laneOffsetM: number
  readonly minDistM: number
  readonly maxDistM: number
  /** Straight tangent extension distances (m) beyond minDistM/maxDistM so wraps stay >250m behind horizon fog */
  readonly extendBeforeM: number
  readonly extendAfterM: number
  /**
   * Continuous non-disappearing pacing mode:
   * - 'free': continuous flow across the extended corridor (wraps strictly behind horizon fog!)
   * - 'lead-ahead': smoothly cruises ahead of player & continues straight past the turn (NEVER vanishes!)
   * - 'trail-behind': smoothly follows behind player & continues straight past the turn (NEVER pops in!)
   */
  readonly pacing?: TrafficPacingMode
  readonly leadGapM?: number
  readonly busStopDistM?: number
}

/**
 * Sample any straight or curved street corridor smoothly EVEN PAST its route turn endpoints
 * by projecting along the exact straight street tangent. Guarantees vehicles drive naturally
 * through intersections and fade beyond the 255m horizon fog instead of vanishing in mid-view!
 */
function sampleExtendedCorridor(
  index: RouteIndex,
  minDistM: number,
  maxDistM: number,
  s: number,
): { readonly position: CoordTuple; readonly bearing: number } {
  if (s < minDistM) {
    const base = sampleRouteAtDistance(index, minDistM)
    const straightBrg = sampleRouteAtDistance(index, Math.min(maxDistM, minDistM + 2)).bearing
    const backBrg = (straightBrg + 180) % 360
    const backAxis = (backBrg + 270) % 360
    return {
      position: offsetLateral(base.position, backAxis, minDistM - s),
      bearing: straightBrg,
    }
  }
  if (s > maxDistM) {
    const base = sampleRouteAtDistance(index, maxDistM)
    const straightBrg = sampleRouteAtDistance(index, Math.max(minDistM, maxDistM - 2)).bearing
    const fwdAxis = (straightBrg + 270) % 360
    return {
      position: offsetLateral(base.position, fwdAxis, s - maxDistM),
      bearing: straightBrg,
    }
  }
  return sampleRouteAtDistance(index, s)
}

/**
 * Smooth piecewise-monotonic spline evaluator for interactive intersection actors (All-Way Stop
 * right-of-way turn-taking, Plaza Exit crossing car, and Plaza Return left-turn yield car).
 * Returns position `s` (meters along axis), instant speed (m/s), and `isBraking` with ZERO reversals!
 */
function evalMonotonicMotion(
  clock: number,
  knots: readonly (readonly [number, number])[],
): { readonly s: number; readonly speedMs: number; readonly isBraking: boolean } {
  if (clock <= knots[0][0]) {
    const slope = (knots[1][1] - knots[0][1]) / Math.max(0.001, knots[1][0] - knots[0][0])
    return {
      s: knots[0][1] + (clock - knots[0][0]) * slope,
      speedMs: Math.max(0, slope),
      isBraking: false,
    }
  }
  for (let i = 1; i < knots.length; i++) {
    const [t0, s0] = knots[i - 1]
    const [t1, s1] = knots[i]
    if (clock <= t1 || i === knots.length - 1) {
      const spanT = Math.max(0.001, t1 - t0)
      const u = Math.max(0, Math.min(1, (clock - t0) / spanT))
      const deltaS = s1 - s0
      // Use smooth cubic Hermite ease when transitioning into/out of a full stop (deltaS ≈ 0)
      const prevDelta = i >= 2 ? knots[i - 1][1] - knots[i - 2][1] : deltaS
      const nextDelta = i + 1 < knots.length ? knots[i + 1][1] - knots[i][1] : deltaS
      if (Math.abs(deltaS) < 0.05) {
        return { s: s0, speedMs: 0, isBraking: true }
      }
      const stopAtStart = Math.abs(prevDelta) < 0.05
      const stopAtEnd = Math.abs(nextDelta) < 0.05
      let easedU = u
      let du = 1
      if (stopAtStart && stopAtEnd) {
        easedU = u * u * (3 - 2 * u)
        du = 6 * u * (1 - u)
      } else if (stopAtStart) {
        easedU = u * u
        du = 2 * u
      } else if (stopAtEnd) {
        easedU = 1 - (1 - u) * (1 - u)
        du = 2 * (1 - u)
      }
      const s = clock > t1 ? s1 + (clock - t1) * (deltaS / spanT) : s0 + deltaS * easedU
      const instSpeed = Math.max(0, (deltaS / spanT) * (clock > t1 ? 1 : du))
      const isBraking = stopAtEnd && u > 0.35 && clock <= t1
      return { s, speedMs: instSpeed, isBraking }
    }
  }
  const last = knots[knots.length - 1]
  return { s: last[1], speedMs: 0, isBraking: false }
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
 * Build continuous, fog-horizon-extended Port Union arterial & residential traffic specs:
 * - ZERO disappearing cars (no `if (dist > maxDistM) continue` cuts!).
 * - ZERO visible wraps/teleports (every loop wraps >= 280m beyond corridor ends, past the 255m fog!).
 * - Identical-speed lane spacing guarantees ZERO traffic-to-traffic collisions for all t >= 0.
 */
function buildExtendedCorridorSpecs(route: G2Route): readonly ExtendedCorridorSpec[] {
  const isRouteA = route.id === 'durness-hill-loop'
  const shepMin = isRouteA ? 1148 : 1102
  const shepMax = isRouteA ? 1495 : 1926
  const shepExt = 320
  const shepLoopSpan = shepMax - shepMin + shepExt * 2

  const kingMin = isRouteA ? 1553 : 1982
  const kingMax = isRouteA ? 1805 : 2235
  // Keep southwest tail at 320m (strictly clear of Tideswell South!); put Route B extra length northeast past Sheppard!
  const kingExtBefore = isRouteA ? 320 : 800
  const kingExtAfter = 320
  const kingLoopSpan = kingMax - kingMin + kingExtBefore + kingExtAfter
  const kingBusStop = isRouteA ? 1688 : 2117

  const rylRetMin = isRouteA ? 1858 : 2287
  const rylRetMax = isRouteA ? 2153 : 2582

  // Lockstep arterial intersection cycle period T so Sheppard Ave E and Kingston Rd cars cross
  // Sheppard x Kingston in strictly disjoint green-phase windows (>=11.5s / >=165m safety buffer for ALL t >= 0!)
  const cycleT = isRouteA ? 64 : 96
  const vShep = shepLoopSpan / cycleT
  const vKing = kingLoopSpan / cycleT
  const shepCrossDist = shepMax + 21
  const kingCrossDist = kingMin - 37

  return [
    // --- SHEPPARD AVE E (4-lane 14.4m arterial; extends straight past Kingston Rd into Port Union Rd!) ---
    {
      id: 'sheppard-lead-sedan',
      kind: 'sedan',
      colorHex: 0x94a3b8,
      startDistM: shepMin + 120,
      speedMs: 14.8,
      direction: 1,
      laneOffsetM: 4.9,
      minDistM: shepMin,
      maxDistM: shepMax,
      extendBeforeM: 320,
      extendAfterM: 380,
      pacing: 'lead-ahead',
      leadGapM: 42,
    },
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
      extendBeforeM: 320,
      extendAfterM: 380,
      pacing: 'lead-ahead',
      leadGapM: 38,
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
      extendBeforeM: 340,
      extendAfterM: 380,
      pacing: 'trail-behind',
      leadGapM: 38,
    },
    // Opposite-direction Sheppard inner lane (crosses Sheppard x Kingston strictly inside [0.08T..0.38T]!)
    {
      id: 'sheppard-oncoming-1',
      kind: 'sedan',
      colorHex: 0x0f766e,
      startDistM: shepCrossDist + vShep * (0.08 * cycleT),
      speedMs: vShep,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: shepMin,
      maxDistM: shepMax,
      extendBeforeM: shepExt,
      extendAfterM: shepExt,
    },
    {
      id: 'sheppard-oncoming-3',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: shepCrossDist + vShep * (0.3 * cycleT),
      speedMs: vShep,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: shepMin,
      maxDistM: shepMax,
      extendBeforeM: shepExt,
      extendAfterM: shepExt,
    },
    // Opposite-direction Sheppard outer lane (crosses Sheppard x Kingston strictly inside [0.08T..0.38T]!)
    {
      id: 'sheppard-oncoming-2',
      kind: 'hatchback',
      colorHex: 0xb91c1c,
      startDistM: shepCrossDist + vShep * (0.16 * cycleT),
      speedMs: vShep,
      direction: -1,
      laneOffsetM: 5.3,
      minDistM: shepMin,
      maxDistM: shepMax,
      extendBeforeM: shepExt,
      extendAfterM: shepExt,
    },
    {
      id: 'sheppard-oncoming-4',
      kind: 'sedan',
      colorHex: 0x475569,
      startDistM: shepCrossDist + vShep * (0.38 * cycleT),
      speedMs: vShep,
      direction: -1,
      laneOffsetM: 5.3,
      minDistM: shepMin,
      maxDistM: shepMax,
      extendBeforeM: shepExt,
      extendAfterM: shepExt,
    },

    // --- KINGSTON RD SW (4-lane 14.4m arterial; extends straight southwest past Rylander Blvd!) ---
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
      extendBeforeM: 320,
      extendAfterM: 380,
      pacing: 'lead-ahead',
      leadGapM: 34,
      busStopDistM: kingBusStop,
    },
    // Kingston left-lane car & oncoming cars cross Sheppard x Kingston strictly inside [0.56T..0.80T]!
    {
      id: 'kingston-passing-hatch',
      kind: 'hatchback',
      colorHex: 0x475569,
      startDistM: kingCrossDist - vKing * (0.64 * cycleT),
      speedMs: vKing,
      direction: 1,
      laneOffsetM: 1.85,
      minDistM: kingMin,
      maxDistM: kingMax,
      extendBeforeM: kingExtBefore,
      extendAfterM: kingExtAfter,
    },
    {
      id: 'kingston-oncoming-1',
      kind: 'suv',
      colorHex: 0x334155,
      startDistM: kingCrossDist + vKing * (0.56 * cycleT),
      speedMs: vKing,
      direction: -1,
      laneOffsetM: 2.15,
      minDistM: kingMin,
      maxDistM: kingMax,
      extendBeforeM: kingExtBefore,
      extendAfterM: kingExtAfter,
    },
    {
      id: 'kingston-oncoming-2',
      kind: 'sedan',
      colorHex: 0x64748b,
      startDistM: kingCrossDist + vKing * (0.8 * cycleT),
      speedMs: vKing,
      direction: -1,
      laneOffsetM: 5.3,
      minDistM: kingMin,
      maxDistM: kingMax,
      extendBeforeM: kingExtBefore,
      extendAfterM: kingExtAfter,
    },

    // --- RYLANDER BLVD RETURN LEAD (continues straight west past 91 Rylander Plaza -> NEVER vanishes!) ---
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
      extendBeforeM: 280,
      extendAfterM: 340,
      pacing: 'lead-ahead',
      leadGapM: 38,
    },
  ]
}

export const TrafficWorldLive = Layer.succeed(TrafficWorld, {
  computeWorld: (route, index, elapsedSec, playerDistM, playerContext) =>
    Effect.sync(() => {
      const specs = buildExtendedCorridorSpecs(route)
      const traffic: TrafficActor[] = []
      const isRouteA = route.id === 'durness-hill-loop'

      // 1. Real curb-parked reference cars (Parallel Park target + Hill Park neighbor)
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

      // 2. INTERACTIVE REAL-WORLD TRAFFIC SCENARIOS (Zero disappearance, zero teleport, true yielding!)

      // 2a. Plaza Exit (70m) & Rylander Westbound (100..235m) Eastbound Oncoming Traffic
      // Car #1 passes cleanly right in front of your nose during your 3s stop at Plaza Exit (70m),
      // then continues straight east past Kingston Rd; Car #2 passes you mid-block on Rylander West!
      const plazaExitCpId = isRouteA ? 'r1-rylander-exit' : 'r2-rylander-exit'
      const plazaExitDone = Boolean(playerContext?.dwellCompletedIds?.has(plazaExitCpId))
      const plazaDwellElapsed = plazaExitDone
        ? 3.0
        : Math.abs(playerDistM - 70) <= 1.2 && playerContext?.isDwelling
          ? Math.max(0, Math.min(3.0, 3.0 - playerContext.dwellRemainingSec))
          : playerDistM > 71.2
            ? 3.0
            : 0
      const plazaClock = Math.max(0, playerDistM) + plazaDwellElapsed * 10 // 0..70 approach, 70..100 dwell, 100+ depart
      // Axis along Rylander West (100..235m) heading EASTBOUND (decreasing route distance s!)
      // s = 82 is right across the Plaza Exit driveway; s = -260 is >320m east past Kingston Rd!
      const rylExitMotion = evalMonotonicMotion(plazaClock, [
        [0, 172],
        [70, 96],
        [94, 62], // Passes right across Plaza Exit (82m) during your 3-second stop, clearing cleanly before you turn!
        [360, -210],
        [9999, -210],
      ])
      const rylExitDist = rylExitMotion.s
      const rylExitSample = sampleExtendedCorridor(index, 100, 235, rylExitDist)
      const rylEastBrg = (rylExitSample.bearing + 180) % 360
      traffic.push({
        id: 'rylander-oncoming-1',
        kind: 'suv',
        colorHex: 0x7f1d1d,
        position: offsetLateral(rylExitSample.position, rylEastBrg, 2.15),
        bearing: rylEastBrg,
        speedKmh: Math.round(rylExitMotion.speedMs * 3.6),
        isBraking: rylExitMotion.isBraking,
        isParked: false,
      })

      // Second eastbound car passes cleanly mid-block on Rylander West (d=130..200m) then continues east past Plaza!
      const rylMidDist = Math.max(-160, 230 - Math.max(0, plazaClock - 100) * 1.05)
      const rylMidSample = sampleExtendedCorridor(index, 100, 235, rylMidDist)
      const rylMidBrg = (rylMidSample.bearing + 180) % 360
      traffic.push({
        id: 'rylander-oncoming-2',
        kind: 'sedan',
        colorHex: 0x475569,
        position: offsetLateral(rylMidSample.position, rylMidBrg, 2.15),
        bearing: rylMidBrg,
        speedKmh: 35,
        isBraking: false,
        isParked: false,
      })

      // 2b. RYLANDER & TIDESWELL 3-WAY ALL-WAY STOP (244m) — Authentic First-to-Stop Right-of-Way!
      // Southbound Tideswell axis through intersection center (d=260m):
      // s < 0 = north of Rylander (white stop bar at s = -10.9m, front bumper stops cleanly at s = -13.5m)
      // s > 0 = south of Rylander (continues straight south down Tideswell past horizon fog!)
      const tideswellCpId = isRouteA ? 'r1-tideswell-right' : 'r2-tideswell-right'
      const allWayDone = Boolean(playerContext?.dwellCompletedIds?.has(tideswellCpId))
      const allWayDwellElapsed = allWayDone
        ? 3.0
        : Math.abs(playerDistM - 244) <= 1.2 && playerContext?.isDwelling
          ? Math.max(0, Math.min(3.0, 3.0 - playerContext.dwellRemainingSec))
          : playerDistM > 245.2
            ? 3.0
            : 0
      const awClock = Math.max(0, playerDistM - 160) + allWayDwellElapsed * 10
      const tidCenter = sampleRouteAtDistance(index, 260).position
      const tidNorthBrg = sampleRouteAtDistance(index, 276).bearing
      const tidSouthBrg = (tidNorthBrg + 180) % 360
      const tidSouthAxis = (tidSouthBrg + 270) % 360

      // Cross-Traffic SUV #1: Stops behind southbound STOP bar, completes its turn across Rylander during your 3s stop!
      // Both SUV #1 and Sedan #2 share IDENTICAL post-stop cruise slope (1.10) so they preserve >=50m gap forever!
      const awCar1 = evalMonotonicMotion(awClock, [
        [0, -64],
        [48, -13.5], // Brakes smoothly to 0 km/h right behind southbound white STOP bar
        [80, -13.5], // Full stop while you pull up to your stop bar
        [108, 22], // Accelerates cleanly through Rylander while your 3s countdown ticks 3 -> 2 -> 1!
        [420, 365.2], // Continues straight south down Tideswell past fog horizon (slope = 1.10)
        [9999, 365.2],
      ])
      const awPos1 = offsetLateral(
        offsetLateral(tidCenter, tidSouthAxis, awCar1.s),
        tidSouthBrg,
        2.15,
      )
      traffic.push({
        id: 'tideswell-allway-cross-1',
        kind: 'suv',
        colorHex: 0x1d4ed8,
        position: awPos1,
        bearing: tidSouthBrg,
        speedKmh: Math.round(awCar1.speedMs * 3.6),
        isBraking: awCar1.isBraking,
        isParked: false,
      })

      // Cross-Traffic Sedan #2: Rolls up behind white STOP bar, holds red brake lights & YIELDS FOR YOU!
      const awCar2 = evalMonotonicMotion(awClock, [
        [0, -118],
        [82, -26], // Queues safely >= 12.5m behind SUV #1
        [106, -13.5], // Rolls smoothly up to southbound white STOP bar & brakes to full stop
        [146, -13.5], // HOLDS & YIELDS with brake lights ON while you finish 3s stop & turn right onto Tideswell!
        [450, 315], // Proceeds smoothly south across Rylander once you clear (50m behind SUV #1!)
        [9999, 315],
      ])
      const awPos2 = offsetLateral(
        offsetLateral(tidCenter, tidSouthAxis, awCar2.s),
        tidSouthBrg,
        2.15,
      )
      traffic.push({
        id: 'tideswell-allway-yield-2',
        kind: 'sedan',
        colorHex: 0x0f766e,
        position: awPos2,
        bearing: tidSouthBrg,
        speedKmh: Math.round(awCar2.speedMs * 3.6),
        isBraking: awCar2.isBraking,
        isParked: false,
      })

      // Mid-block Tideswell southbound oncoming car (strictly behind Sedan #2, passes you along upper Tideswell!)
      const tidMidStart = isRouteA ? 640 : 810
      const tidMidDist = Math.max(20, tidMidStart - Math.max(0, playerDistM - 285) * 0.92)
      const tidMidSample = sampleExtendedCorridor(index, 278, isRouteA ? 495 : 700, tidMidDist)
      const tidMidBrg = (tidMidSample.bearing + 180) % 360
      traffic.push({
        id: 'tideswell-oncoming-1',
        kind: 'suv',
        colorHex: 0x64748b,
        position: offsetLateral(tidMidSample.position, tidMidBrg, 2.15),
        bearing: tidMidBrg,
        speedKmh: 34,
        isBraking: false,
        isParked: false,
      })

      // 2c. Durness Ave Eastbound Oncoming Cars (Route A only — strictly clear of Tideswell intersection!)
      if (isRouteA) {
        const durProgress = Math.max(0, playerDistM - 525)
        const dur1Dist = Math.max(290, 835 - durProgress * 0.85)
        const dur2Dist = Math.max(345, 965 - durProgress * 0.85)
        for (const [id, kind, colorHex, dPos] of [
          ['durness-oncoming-1', 'hatchback', 0x0f766e, dur1Dist],
          ['durness-oncoming-2', 'sedan', 0x64748b, dur2Dist],
        ] as const) {
          const s = sampleExtendedCorridor(index, 548, 805, dPos)
          const brg = (s.bearing + 180) % 360
          traffic.push({
            id,
            kind,
            colorHex,
            position: offsetLateral(s.position, brg, 2.15),
            bearing: brg,
            speedKmh: 32,
            isBraking: false,
            isParked: false,
          })
        }
      }

      // 2d. Rylander Return Left-Turn Yield Oncoming Traffic (passes right past your nose during 2.5s left yield!)
      const plazaReturnCpId = isRouteA ? 'r1-plaza-enter' : 'r2-plaza-enter'
      const plazaReturnDist = isRouteA ? 2166 : 2596
      const rylRetMin = isRouteA ? 1858 : 2287
      const rylRetMax = isRouteA ? 2153 : 2582
      const plazaRetDone = Boolean(playerContext?.dwellCompletedIds?.has(plazaReturnCpId))
      const plazaRetDwell = plazaRetDone
        ? 2.5
        : Math.abs(playerDistM - plazaReturnDist) <= 1.2 && playerContext?.isDwelling
          ? Math.max(0, Math.min(2.5, 2.5 - playerContext.dwellRemainingSec))
          : playerDistM > plazaReturnDist + 1.2
            ? 2.5
            : 0
      const yieldClock = Math.max(0, playerDistM - (rylRetMin - 40)) + plazaRetDwell * 12
      // Mid-block oncoming car passes you along Rylander Return, then continues straight east past Kingston Rd!
      // Starts >=120m west of Tideswell while yieldClock=0 so it is 100% clear of outbound Rylander traffic!
      const retMidDist = rylRetMax + 265 - yieldClock * 0.95
      const retMidSample = sampleExtendedCorridor(index, rylRetMin, rylRetMax, retMidDist)
      const retMidBrg = (retMidSample.bearing + 180) % 360
      traffic.push({
        id: 'rylander-return-oncoming-1',
        kind: 'sedan',
        colorHex: 0x475569,
        position: offsetLateral(retMidSample.position, retMidBrg, 2.15),
        bearing: retMidBrg,
        speedKmh: 36,
        isBraking: false,
        isParked: false,
      })

      // Left-turn yield SUV: approaches during your 2.5s left-turn yield at Plaza Return, clears right past your nose,
      // and continues straight east down Rylander toward Kingston Rd while you turn left into 91 Rylander Plaza!
      const retYieldDist = rylRetMax + 356 - yieldClock * 0.95
      const retYieldSample = sampleExtendedCorridor(index, rylRetMin, rylRetMax, retYieldDist)
      const retYieldBrg = (retYieldSample.bearing + 180) % 360
      traffic.push({
        id: 'rylander-yield-suv',
        kind: 'suv',
        colorHex: 0x334155,
        position: offsetLateral(retYieldSample.position, retYieldBrg, 2.15),
        bearing: retYieldBrg,
        speedKmh: 36,
        isBraking: false,
        isParked: false,
      })

      // 2e. Sheppard Ave E Road Cyclist (pedaling smoothly along outer right curb edge, safely clear of Kingston x Sheppard!)
      const shepMinCyc = isRouteA ? 1148 : 1102
      const shepMaxCyc = isRouteA ? 1495 : 1926
      const cycProgress = Math.max(0, playerDistM - (shepMinCyc - 35))
      const cycDist = Math.min(shepMaxCyc - 24, shepMinCyc + 95 + cycProgress * 0.32)
      const cycSample = sampleExtendedCorridor(index, shepMinCyc, shepMaxCyc, cycDist)
      traffic.push({
        id: 'sheppard-cyclist',
        kind: 'cyclist',
        colorHex: 0x0ea5e9,
        position: offsetLateral(cycSample.position, cycSample.bearing, 7.05),
        bearing: cycSample.bearing,
        speedKmh: 19,
        isBraking: false,
        isParked: false,
      })

      // 3. Living Arterial Corridor Fleet (Sheppard Ave E + Kingston Rd + Rylander Return Lead)
      // ZERO disappearances (`continue` eliminated!), ZERO visible wraps (extended >= 280m past fog!)
      let nearbyAlert: string | null = null

      for (const spec of specs) {
        const loopMin = spec.minDistM - spec.extendBeforeM
        const loopMax = spec.maxDistM + spec.extendAfterM
        const loopSpan = Math.max(120, loopMax - loopMin)
        let dist: number

        if (spec.pacing === 'lead-ahead') {
          const gap = spec.leadGapM ?? 36
          // Continuous monotonic forward progression — smoothly continues STRAIGHT past the turn off-ramp!
          dist = Math.min(loopMax, Math.max(spec.minDistM + 18, playerDistM + gap))
        } else if (spec.pacing === 'trail-behind') {
          const gap = spec.leadGapM ?? 36
          // Keep >=60m behind lead-ahead far-field clamp so trailing car NEVER stacks on lead car!
          dist = Math.max(loopMin, Math.min(loopMax - 60, playerDistM - gap))
        } else {
          const rawOffset =
            (spec.startDistM - loopMin + spec.direction * spec.speedMs * elapsedSec) % loopSpan
          dist = loopMin + (((rawOffset % loopSpan) + loopSpan) % loopSpan)
        }

        const sample = sampleExtendedCorridor(index, spec.minDistM, spec.maxDistM, dist)
        const travelBearing = spec.direction === 1 ? sample.bearing : (sample.bearing + 180) % 360
        const pos = offsetLateral(sample.position, travelBearing, spec.laneOffsetM)

        // TTC Bus 86 activates right amber turn signal + glowing red brake lights approaching Kingston Rd Shelter!
        const isBusApproach =
          spec.kind === 'ttc-bus' &&
          spec.busStopDistM !== undefined &&
          dist >= spec.busStopDistM - 34 &&
          dist <= spec.busStopDistM + 12
        const isBusLeaving =
          spec.kind === 'ttc-bus' &&
          spec.busStopDistM !== undefined &&
          dist > spec.busStopDistM + 12 &&
          dist <= spec.busStopDistM + 36
        const isBusStop =
          spec.kind === 'ttc-bus' &&
          spec.busStopDistM !== undefined &&
          Math.abs(dist - spec.busStopDistM) < 18

        const actorSignal: 'none' | 'left' | 'right' = isBusApproach
          ? 'right'
          : isBusLeaving
            ? 'left'
            : 'none'

        traffic.push({
          id: spec.id,
          kind: spec.kind,
          colorHex: spec.colorHex,
          position: pos,
          bearing: travelBearing,
          speedKmh: isBusStop ? 8 : Math.round(spec.speedMs * 3.6),
          isBraking: isBusStop,
          isParked: false,
          signal: actorSignal,
        })

        // Alert about TTC Bus when player is on Kingston Rd and bus is genuinely ahead
        const aheadGapM = dist - playerDistM
        if (
          spec.kind === 'ttc-bus' &&
          playerDistM >= spec.minDistM - 15 &&
          playerDistM <= spec.maxDistM + 10 &&
          aheadGapM > 0 &&
          aheadGapM < 85
        ) {
          nearbyAlert = isBusStop
            ? 'TTC Bus Slowing at Stop Ahead · Leave 3s Space'
            : 'TTC Bus in Right Lane · Maintain Safe Buffer'
        }
      }

      // 4. Pedestrians intentionally disabled for clean Tesla vehicle-focused FSD visualization
      const pedestrians: PedestrianActor[] = []

      // 5. Live Synchronized 3D Street Props (STOP signs + Intelligent Traffic Lights — NEVER run red!)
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
