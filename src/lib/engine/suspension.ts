/**
 * Pure real-world vehicle chassis suspension dynamics (Tesla Model S / 3 low-CG tuning).
 * Computes subtle longitudinal pitch (braking nose-dip / acceleration squat),
 * outward lateral body roll through corners, and micro chassis heave so the car feels
 * genuinely weighted, grounded, and alive without ever looking cartoonish.
 */

export interface SuspensionState {
  /** Longitudinal pitch offset in radians (negative = nose dips down under braking, positive = nose lifts on accel) */
  readonly pitchOffsetRad: number
  /** Lateral roll angle in radians around local -Z forward axis (positive = rolls right in a left turn, negative = rolls left in a right turn) */
  readonly rollRad: number
  /** Vertical chassis suspension heave in meters (slight compression under braking) */
  readonly heaveM: number
  /** Previous frame speed in m/s for computing longitudinal acceleration */
  readonly lastSpeedMps: number
  /** Previous frame heading in degrees for computing yaw rate */
  readonly lastBearingDeg: number
}

export interface SuspensionInput {
  readonly speedKmh: number
  readonly bearingDeg: number
  readonly isBraking: boolean
  readonly isDwelling: boolean
}

export const INITIAL_SUSPENSION_STATE: SuspensionState = {
  pitchOffsetRad: 0,
  rollRad: 0,
  heaveM: 0,
  lastSpeedMps: 0,
  lastBearingDeg: 0,
}

const MAX_BRAKE_DIP_RAD = -0.028 // ~-1.6° subtle nose dip
const MAX_ACCEL_SQUAT_RAD = 0.019 // ~+1.1° gentle launch squat
const MAX_BODY_ROLL_RAD = 0.036 // ~±2.1° low-CG EV corner lean
const MAX_BRAKE_HEAVE_M = -0.016 // -1.6 cm spring compression under braking

function signedAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * Step critically-damped frame-rate independent chassis suspension dynamics.
 * Pure, deterministic, zero Three.js dependency so it is 100% unit-testable.
 */
export function stepSuspensionDynamics(
  prev: SuspensionState,
  input: SuspensionInput,
  deltaSec: number,
  reset = false,
): SuspensionState {
  const speedMps = Math.max(0, input.speedKmh / 3.6)
  const dt = clamp(deltaSec, 0.008, 0.1)

  if (reset) {
    return {
      pitchOffsetRad: 0,
      rollRad: 0,
      heaveM: 0,
      lastSpeedMps: speedMps,
      lastBearingDeg: input.bearingDeg,
    }
  }

  // 1. Longitudinal acceleration (m/s^2) -> braking nose-dip & acceleration squat
  const rawAccelMps2 = clamp((speedMps - prev.lastSpeedMps) / dt, -7.5, 4.5)
  // Slight nose settle right as the car brakes to a stop; relaxes smoothly to 0 once stopped
  const brakeBias = input.isBraking && speedMps > 0.35 ? -0.006 : 0
  const targetPitch = input.isDwelling
    ? 0
    : clamp(rawAccelMps2 * 0.0055 + brakeBias, MAX_BRAKE_DIP_RAD, MAX_ACCEL_SQUAT_RAD)

  // 2. Lateral acceleration a_lat = v * omega (m/s^2) -> gentle outward body roll in turns
  // Compass bearing increases clockwise (turning right -> deltaDeg > 0).
  // In Three.js YXZ with forward = -Z and right = +X:
  //   rotation.z > 0 leans top of car toward -X (LEFT = outward on a RIGHT turn!).
  //   rotation.z < 0 leans top of car toward +X (RIGHT = outward on a LEFT turn!).
  const dBrgDeg = signedAngleDeltaDeg(prev.lastBearingDeg, input.bearingDeg)
  const yawRateRadPerSec = clamp((dBrgDeg * Math.PI) / 180 / dt, -1.6, 1.6)
  const lateralAccelMps2 = speedMps * yawRateRadPerSec
  const targetRoll = input.isDwelling
    ? 0
    : clamp(lateralAccelMps2 * 0.0072, -MAX_BODY_ROLL_RAD, MAX_BODY_ROLL_RAD)

  // 3. Subtle spring compression heave under deceleration
  const targetHeave =
    !input.isDwelling && rawAccelMps2 < -0.5 ? clamp(rawAccelMps2 * 0.003, MAX_BRAKE_HEAVE_M, 0) : 0

  // Frame-rate independent exponential spring-damper smoothing (~8 Hz natural feel)
  const pitchAlpha = 1 - Math.exp(-8.5 * dt)
  const rollAlpha = 1 - Math.exp(-7.5 * dt)
  const heaveAlpha = 1 - Math.exp(-9.0 * dt)

  return {
    pitchOffsetRad: prev.pitchOffsetRad + (targetPitch - prev.pitchOffsetRad) * pitchAlpha,
    rollRad: prev.rollRad + (targetRoll - prev.rollRad) * rollAlpha,
    heaveM: prev.heaveM + (targetHeave - prev.heaveM) * heaveAlpha,
    lastSpeedMps: speedMps,
    lastBearingDeg: input.bearingDeg,
  }
}
