import type { Gear, ManeuverKind, TurnSignal } from '../domain/schema'

export interface ManeuverPose {
  /** Longitudinal offset along the street axis relative to checkpoint distance (meters, +forward) */
  readonly forwardOffsetM: number
  /** Lateral offset right of road centerline (meters, +right curb at +4.30m, left curb at -4.30m) */
  readonly lateralOffsetM: number
  /** Heading offset in degrees relative to route bearing (negative = turned LEFT, positive = turned RIGHT) */
  readonly yawOffsetDeg: number
  /** Realistic front wheel steering angle in degrees (-34 = full lock left, +34 = full lock right) */
  readonly wheelSteerDeg: number
  /** Active transmission gear for HUD & 3D reverse lights */
  readonly gear: Gear
  /** Active turn signal for HUD & 3D amber blinkers */
  readonly signal: TurnSignal
  /** Realistic maneuvering speed (km/h) */
  readonly speedKmh: number
  /** Brake lights active (stopping / holding between gear shifts or parked) */
  readonly isBraking: boolean
  /** Live step-by-step Ontario G2 maneuver label for HUD & Scenario Coach */
  readonly stepLabel: string
  /** Concise examiner instruction for Scenario Coach action line */
  readonly stepAction: string
  /** Short sign/phase pill badge */
  readonly badgeLabel: string
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function segT(u: number, start: number, end: number): number {
  return smoothstep((u - start) / Math.max(0.0001, end - start))
}

/**
 * Compute authentic real-world Ontario G2 Parallel Parking choreography:
 * 1. Pull up side-by-side (~0.75m gap) beside the target parked sedan (Signal RIGHT, Gear D)
 * 2. Shift to R, look out rear window, reverse 45° into curb space (Steer HARD RIGHT, Signal RIGHT)
 * 3. Counter-steer full LEFT to tuck nose parallel within 22cm of curb (Gear R, Signal RIGHT)
 * 4. Straighten wheels, shift to Park (P) + E-Brake, cancel signal
 * 5. Signal LEFT, blind spot check, pull smoothly out into lane to pass target car (Gear D)
 */
export function evaluateParallelParkPose(uRaw: number): ManeuverPose {
  const u = Math.max(0, Math.min(1, uRaw))

  // Phase 1a (0.00 -> 0.17): Pull up parallel alongside target sedan (~1m side clearance)
  if (u < 0.17) {
    const t = segT(u, 0, 0.17)
    return {
      forwardOffsetM: lerp(0, 6.0, t),
      lateralOffsetM: 0.78,
      yawOffsetDeg: 0,
      wheelSteerDeg: 0,
      gear: 'D',
      signal: 'right',
      speedKmh: t > 0.8 ? Math.round(lerp(9, 1, (t - 0.8) / 0.2)) : 9,
      isBraking: t > 0.72,
      badgeLabel: 'STEP 1/5',
      stepLabel: 'Align Parallel Beside Target Car (~1 m Side Gap)',
      stepAction: 'Right signal ON · Stop mirror-to-mirror leaving ~1 m clearance on side',
    }
  }

  // Phase 1b (0.17 -> 0.22): Full stop alongside target car, shift to R & 1 full turn RIGHT
  if (u < 0.22) {
    return {
      forwardOffsetM: 6.0,
      lateralOffsetM: 0.78,
      yawOffsetDeg: 0,
      wheelSteerDeg: 32,
      gear: 'R',
      signal: 'right',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'STEP 2/5',
      stepLabel: 'Shift to R · Steer 1 Full Turn RIGHT',
      stepAction: 'Right signal ON · 360° check · Look out REAR window (never camera-only)',
    }
  }

  // Phase 2 (0.22 -> 0.48): Reverse at 45° until target car's taillight appears in passenger side window
  if (u < 0.48) {
    const t = segT(u, 0.22, 0.48)
    return {
      forwardOffsetM: lerp(6.0, 1.2, t),
      lateralOffsetM: lerp(0.78, 1.98, t * t),
      yawOffsetDeg: lerp(0, -36, t),
      wheelSteerDeg: 32,
      gear: 'R',
      signal: 'right',
      speedKmh: 4,
      isBraking: false,
      badgeLabel: 'STEP 2/5',
      stepLabel: 'Reverse 45° Until Taillight Hits Side Window',
      stepAction: 'Keep 1 full turn RIGHT in R until target rear taillight shows in side window',
    }
  }

  // Phase 3 (0.48 -> 0.70): Steer ALL THE WAY LEFT while reversing to tuck parallel & leave safe front gap
  if (u < 0.7) {
    const t = segT(u, 0.48, 0.7)
    return {
      forwardOffsetM: lerp(1.2, -2.2, t),
      lateralOffsetM: lerp(1.98, 3.18, t),
      yawOffsetDeg: lerp(-36, 0, t),
      wheelSteerDeg: t > 0.88 ? lerp(-34, 0, (t - 0.88) / 0.12) : -34,
      gear: 'R',
      signal: 'right',
      speedKmh: t > 0.85 ? Math.round(lerp(3, 0, (t - 0.85) / 0.15)) : 3,
      isBraking: t > 0.82,
      badgeLabel: 'STEP 3/5',
      stepLabel: 'Steer Full Lock LEFT While Reversing',
      stepAction: 'Taillight visible in window -> full LEFT to tuck parallel <=30 cm from curb',
    }
  }

  // Phase 4 (0.70 -> 0.84): Straighten wheels, safe distance behind target car, Park (P) + E-Brake
  if (u < 0.84) {
    return {
      forwardOffsetM: -2.2,
      lateralOffsetM: 3.18,
      yawOffsetDeg: 0,
      wheelSteerDeg: 0,
      gear: 'P',
      signal: 'none',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'STEP 4/5',
      stepLabel: 'Straighten Wheels · Safe Gap · Park (P) ✓',
      stepAction: 'Wheels straight · Safe space behind car · <=30 cm curb · P + E-Brake ON',
    }
  }

  // Phase 5 (0.84 -> 1.00): Signal LEFT, blind spot check, smoothly pull out into driving lane
  const t = segT(u, 0.84, 1.0)
  return {
    forwardOffsetM: lerp(-2.2, 0, t),
    lateralOffsetM: lerp(3.18, 1.35, t),
    yawOffsetDeg: -22 * Math.sin(t * Math.PI),
    wheelSteerDeg: lerp(-24, 0, t),
    gear: 'D',
    signal: 'left',
    speedKmh: Math.round(lerp(4, 10, t)),
    isBraking: false,
    badgeLabel: 'STEP 5/5',
    stepLabel: 'Signal LEFT · Blind Spot Check & Pull Out',
    stepAction: 'Left signal ON · Check left mirror & blind spot · Clear target car smoothly',
  }
}

/**
 * Compute authentic real-world Ontario G2 Three-Point Turn (K-Turn) choreography:
 * 1. Pull over to right curb & stop completely (Signal RIGHT, Gear D, 360° check)
 * 2. Point 1: Signal LEFT, Gear D, Full Lock LEFT across road, stop cleanly before far curb
 * 3. Point 2: Signal RIGHT, Gear R (reverse lights ON), Full Lock RIGHT back across road
 * 4. Point 3: Signal LEFT, Gear D, pull cleanly into opposite lane facing 180°!
 * 5. Smoothly rejoin the Port Union route loop via a curb-safe turnaround (ZERO snap/teleport)
 */
export function evaluateThreePointTurnPose(uRaw: number): ManeuverPose {
  const u = Math.max(0, Math.min(1, uRaw))

  // Step 1a (0.00 -> 0.08): Signal RIGHT, pull over & full stop at right curb
  if (u < 0.08) {
    const settleT = segT(u, 0, 0.05)
    return {
      forwardOffsetM: 0,
      lateralOffsetM: lerp(3.05, 3.18, settleT),
      yawOffsetDeg: 0,
      wheelSteerDeg: 0,
      gear: 'D',
      signal: 'right',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'POINT 0/3',
      stepLabel: 'Signal RIGHT · Stop at Right Curb',
      stepAction: 'Full stop near right curb · Scan ahead & behind for clear road',
    }
  }

  // Step 1b (0.08 -> 0.12): Signal LEFT + 360° blind spot check BEFORE moving into Point 1!
  if (u < 0.12) {
    return {
      forwardOffsetM: 0,
      lateralOffsetM: 3.18,
      yawOffsetDeg: 0,
      wheelSteerDeg: -34,
      gear: 'D',
      signal: 'left',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'POINT 1/3',
      stepLabel: 'Signal LEFT · 360° Check · Full Lock Left',
      stepAction: 'Left signal ON before moving · Check left blind spot & oncoming flow',
    }
  }

  // Step 2a (0.12 -> 0.30): Point 1 — Forward full-lock LEFT across road
  if (u < 0.3) {
    const t = segT(u, 0.12, 0.3)
    return {
      forwardOffsetM: lerp(0, 4.2, t),
      lateralOffsetM: lerp(3.18, -1.6, t),
      yawOffsetDeg: lerp(0, -78, t),
      wheelSteerDeg: -34,
      gear: 'D',
      signal: 'left',
      speedKmh: t > 0.85 ? Math.round(lerp(6, 0, (t - 0.85) / 0.15)) : 6,
      isBraking: t > 0.82,
      badgeLabel: 'POINT 1/3',
      stepLabel: 'Point 1 · Signal LEFT & Full Lock Across',
      stepAction: 'Left blind spot · Steer full LEFT in D · Stop cleanly before far curb',
    }
  }

  // Step 2b (0.30 -> 0.34): Full stop before far curb, shift to R + Signal RIGHT
  if (u < 0.34) {
    return {
      forwardOffsetM: 4.2,
      lateralOffsetM: -1.6,
      yawOffsetDeg: -78,
      wheelSteerDeg: 34,
      gear: 'R',
      signal: 'right',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'POINT 2/3',
      stepLabel: 'Stop Before Curb · Shift R + Right Signal',
      stepAction: 'Never touch curb · Signal RIGHT · Turn wheels full RIGHT · Look out rear window',
    }
  }

  // Step 3a (0.34 -> 0.52): Point 2 — Reverse full-lock RIGHT back across road
  if (u < 0.52) {
    const t = segT(u, 0.34, 0.52)
    return {
      forwardOffsetM: lerp(4.2, 0.3, t),
      lateralOffsetM: lerp(-1.6, 1.65, t),
      yawOffsetDeg: lerp(-78, -148, t),
      wheelSteerDeg: 34,
      gear: 'R',
      signal: 'right',
      speedKmh: t > 0.85 ? Math.round(lerp(5, 0, (t - 0.85) / 0.15)) : 5,
      isBraking: t > 0.82,
      badgeLabel: 'POINT 2/3',
      stepLabel: 'Point 2 · Reverse Full RIGHT Across Road',
      stepAction: 'Gear R · Look out REAR window · Stop cleanly before near curb',
    }
  }

  // Step 3b (0.52 -> 0.56): Full stop before near curb, shift to D + Signal LEFT
  if (u < 0.56) {
    return {
      forwardOffsetM: 0.3,
      lateralOffsetM: 1.65,
      yawOffsetDeg: -148,
      wheelSteerDeg: -28,
      gear: 'D',
      signal: 'left',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: 'POINT 3/3',
      stepLabel: 'Shift to Drive (D) · Scan Both Ways',
      stepAction: 'Signal LEFT · Check ahead & behind before pulling into opposite lane',
    }
  }

  // Step 4a (0.56 -> 0.68): Point 3 — Forward LEFT squarely into opposite lane (180° complete!)
  if (u < 0.68) {
    const t = segT(u, 0.56, 0.68)
    return {
      forwardOffsetM: lerp(0.3, -3.8, t),
      lateralOffsetM: lerp(1.65, -2.15, t),
      yawOffsetDeg: lerp(-148, -180, t),
      wheelSteerDeg: lerp(-28, 0, t),
      gear: 'D',
      signal: t < 0.7 ? 'left' : 'none',
      speedKmh: t > 0.82 ? Math.round(lerp(8, 0, (t - 0.82) / 0.18)) : 8,
      isBraking: t > 0.8,
      badgeLabel: 'POINT 3/3',
      stepLabel: 'Point 3 · Enter Opposite Lane Cleanly',
      stepAction: 'Straighten wheels in new right-hand lane · Cancel signal',
    }
  }

  // Step 4b (0.68 -> 0.73): Hold completed 180° 3-point turn briefly!
  if (u < 0.73) {
    return {
      forwardOffsetM: -3.8,
      lateralOffsetM: -2.15,
      yawOffsetDeg: -180,
      wheelSteerDeg: 0,
      gear: 'D',
      signal: 'none',
      speedKmh: 0,
      isBraking: true,
      badgeLabel: '180° PASS',
      stepLabel: '3-Point Turn Complete (180°) ✓',
      stepAction: 'Zero curb touch · Full 360° scans · Rejoining Port Union route loop',
    }
  }

  // Step 5 (0.73 -> 1.00): Curb-safe turnaround back to route heading (ZERO snap/teleport!)
  if (u < 0.82) {
    const t = segT(u, 0.73, 0.82)
    return {
      forwardOffsetM: lerp(-3.8, -7.2, t),
      lateralOffsetM: lerp(-2.15, 1.55, t),
      yawOffsetDeg: lerp(-180, -258, t),
      wheelSteerDeg: -34,
      gear: 'D',
      signal: 'left',
      speedKmh: 7,
      isBraking: t > 0.88,
      badgeLabel: 'REJOIN',
      stepLabel: 'Turning Back to Continue Route Loop',
      stepAction: 'Examiner check passed · Returning smoothly toward next intersection',
    }
  }

  if (u < 0.91) {
    const t = segT(u, 0.82, 0.91)
    return {
      forwardOffsetM: lerp(-7.2, -3.8, t),
      lateralOffsetM: lerp(1.55, -1.55, t),
      yawOffsetDeg: lerp(-258, -328, t),
      wheelSteerDeg: 34,
      gear: 'R',
      signal: 'right',
      speedKmh: 5,
      isBraking: t > 0.88,
      badgeLabel: 'REJOIN',
      stepLabel: 'Turning Back to Continue Route Loop',
      stepAction: 'Reversing clear of curb · Preparing to resume Port Union route',
    }
  }

  const t = segT(u, 0.91, 1.0)
  return {
    forwardOffsetM: lerp(-3.8, 0, t),
    lateralOffsetM: lerp(-1.55, 2.15, t),
    yawOffsetDeg: lerp(-328, -360, t),
    wheelSteerDeg: lerp(-24, 0, t),
    gear: 'D',
    signal: t < 0.7 ? 'left' : 'none',
    speedKmh: Math.round(lerp(6, 12, t)),
    isBraking: false,
    badgeLabel: 'REJOIN',
    stepLabel: 'Resuming Port Union Route Loop',
    stepAction: 'Centered in right driving lane · Accelerate smoothly to 40 km/h',
  }
}

/** Evaluate active dwell maneuver pose for Parallel Park & Three-Point Turn (returns null for static dwells) */
export function evaluateActiveManeuverPose(
  kind: ManeuverKind,
  dwellSeconds: number | undefined,
  dwellRemainingSec: number,
  isDwelling: boolean,
): ManeuverPose | null {
  if (!isDwelling || !dwellSeconds || dwellSeconds <= 0) return null
  const u = Math.max(0, Math.min(1, 1 - dwellRemainingSec / dwellSeconds))
  if (kind === 'parallel-park') return evaluateParallelParkPose(u)
  if (kind === 'three-point-turn') return evaluateThreePointTurnPose(u)
  return null
}

/**
 * Helper for 20 Hz mathematical verification: returns the min and max lateral coordinates
 * of all 4 corners of the Tesla (4.25m x 1.80m) at any maneuver pose!
 */
export function getVehicleLateralExtents(
  pose: Pick<ManeuverPose, 'lateralOffsetM' | 'yawOffsetDeg'>,
  halfLenM = 2.125,
  halfWidthM = 0.9,
): { readonly minLatM: number; readonly maxLatM: number } {
  const rad = (pose.yawOffsetDeg * Math.PI) / 180
  const sinY = Math.sin(rad)
  const cosY = Math.cos(rad)
  // Forward unit vector in (s, lat) is (cosY, sinY); Right unit vector is (-sinY, cosY)
  let minLatM = Number.POSITIVE_INFINITY
  let maxLatM = Number.NEGATIVE_INFINITY
  for (const sSign of [-1, 1]) {
    for (const rSign of [-1, 1]) {
      const lat = pose.lateralOffsetM + sSign * halfLenM * sinY + rSign * halfWidthM * cosY
      if (lat < minLatM) minLatM = lat
      if (lat > maxLatM) maxLatM = lat
    }
  }
  return { minLatM, maxLatM }
}
