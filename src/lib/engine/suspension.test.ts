import { describe, expect, it } from 'vitest'
import { INITIAL_SUSPENSION_STATE, stepSuspensionDynamics } from './suspension'

describe('Vehicle chassis suspension dynamics', () => {
  it('dips the nose smoothly under braking and settles cleanly back to level at standstill', () => {
    let state = stepSuspensionDynamics(
      INITIAL_SUSPENSION_STATE,
      { speedKmh: 60, bearingDeg: 90, isBraking: false, isDwelling: false },
      0.05,
      true,
    )

    // Smooth braking from 60 -> 30 km/h over 0.5s
    for (let i = 1; i <= 10; i++) {
      state = stepSuspensionDynamics(
        state,
        { speedKmh: 60 - i * 3, bearingDeg: 90, isBraking: true, isDwelling: false },
        0.05,
      )
    }

    expect(state.pitchOffsetRad).toBeLessThan(-0.01)
    expect(state.pitchOffsetRad).toBeGreaterThanOrEqual(-0.03)
    expect(state.heaveM).toBeLessThan(0)

    // Settle back to 0 during 3-second STOP dwell
    for (let i = 0; i < 40; i++) {
      state = stepSuspensionDynamics(
        state,
        { speedKmh: 0, bearingDeg: 90, isBraking: true, isDwelling: true },
        0.05,
      )
    }
    expect(Math.abs(state.pitchOffsetRad)).toBeLessThan(0.002)
    expect(Math.abs(state.heaveM)).toBeLessThan(0.001)
  })

  it('squats gently backward under brisk acceleration onto 60 km/h Sheppard Ave', () => {
    let state = stepSuspensionDynamics(
      INITIAL_SUSPENSION_STATE,
      { speedKmh: 0, bearingDeg: 100, isBraking: false, isDwelling: false },
      0.05,
      true,
    )

    for (let i = 1; i <= 10; i++) {
      state = stepSuspensionDynamics(
        state,
        { speedKmh: i * 4.5, bearingDeg: 100, isBraking: false, isDwelling: false },
        0.05,
      )
    }

    expect(state.pitchOffsetRad).toBeGreaterThan(0.006)
    expect(state.pitchOffsetRad).toBeLessThanOrEqual(0.02)
  })

  it('leans subtly outward during right and left corners without exceeding realistic EV roll limits', () => {
    // Right turn (bearing increasing clockwise): rollRad should be POSITIVE (leaning left = outward)
    let rightState = stepSuspensionDynamics(
      INITIAL_SUSPENSION_STATE,
      { speedKmh: 28, bearingDeg: 90, isBraking: false, isDwelling: false },
      0.05,
      true,
    )
    for (let i = 1; i <= 10; i++) {
      rightState = stepSuspensionDynamics(
        rightState,
        { speedKmh: 28, bearingDeg: 90 + i * 2.5, isBraking: false, isDwelling: false },
        0.05,
      )
    }
    expect(rightState.rollRad).toBeGreaterThan(0.01)
    expect(rightState.rollRad).toBeLessThanOrEqual(0.036)

    // Left turn (bearing decreasing counter-clockwise): rollRad should be NEGATIVE (leaning right = outward)
    let leftState = stepSuspensionDynamics(
      INITIAL_SUSPENSION_STATE,
      { speedKmh: 28, bearingDeg: 180, isBraking: false, isDwelling: false },
      0.05,
      true,
    )
    for (let i = 1; i <= 10; i++) {
      leftState = stepSuspensionDynamics(
        leftState,
        { speedKmh: 28, bearingDeg: 180 - i * 2.5, isBraking: false, isDwelling: false },
        0.05,
      )
    }
    expect(leftState.rollRad).toBeLessThan(-0.01)
    expect(leftState.rollRad).toBeGreaterThanOrEqual(-0.036)
  })
})
