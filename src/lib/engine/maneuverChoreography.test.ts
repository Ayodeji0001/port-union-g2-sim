import { describe, expect, it } from 'vitest'
import {
  evaluateParallelParkPose,
  evaluateThreePointTurnPose,
  getVehicleLateralExtents,
} from './maneuverChoreography'

describe('Real-world Ontario G2 Parallel Park & Three-Point Turn Choreography', () => {
  it('executes a full 5-step Ontario Parallel Park with proper gears, signals, <=30cm curb finish, and ZERO curb climbs', () => {
    const start = evaluateParallelParkPose(0)
    const sideBySide = evaluateParallelParkPose(0.18)
    const reversing45 = evaluateParallelParkPose(0.35)
    const counterSteering = evaluateParallelParkPose(0.58)
    const parked = evaluateParallelParkPose(0.76)
    const pullingOut = evaluateParallelParkPose(0.92)
    const end = evaluateParallelParkPose(1)

    // Step 1: Pull up side-by-side beside target car with RIGHT signal in D
    expect(start.forwardOffsetM).toBeCloseTo(0, 2)
    expect(start.lateralOffsetM).toBeCloseTo(0.78, 2)
    expect(sideBySide.forwardOffsetM).toBeCloseTo(6.0, 1)
    expect(sideBySide.signal).toBe('right')

    // Step 2: Reverse 45° with Gear R, HARD RIGHT wheel, RIGHT signal
    expect(reversing45.gear).toBe('R')
    expect(reversing45.wheelSteerDeg).toBeGreaterThan(25)
    expect(reversing45.yawOffsetDeg).toBeLessThan(-10)
    expect(reversing45.signal).toBe('right')

    // Step 3: Counter-steer HARD LEFT in Gear R
    expect(counterSteering.gear).toBe('R')
    expect(counterSteering.wheelSteerDeg).toBeLessThan(-25)

    // Step 4: Parked squarely in P, straight wheels, signal cancelled, <=30cm from 4.30m curb!
    expect(parked.gear).toBe('P')
    expect(parked.speedKmh).toBe(0)
    expect(parked.signal).toBe('none')
    expect(parked.wheelSteerDeg).toBe(0)
    expect(parked.yawOffsetDeg).toBe(0)
    const parkedExtents = getVehicleLateralExtents(parked)
    const curbGapCm = (4.3 - parkedExtents.maxLatM) * 100
    expect(curbGapCm).toBeGreaterThan(10)
    expect(curbGapCm).toBeLessThanOrEqual(30)

    // Step 5: Signal LEFT to pull out cleanly to s=0, lat=1.35, yaw=0 (seamless exit!)
    expect(pullingOut.gear).toBe('D')
    expect(pullingOut.signal).toBe('left')
    expect(end.forwardOffsetM).toBeCloseTo(0, 2)
    expect(end.lateralOffsetM).toBeCloseTo(1.35, 2)
    expect(end.yawOffsetDeg).toBeCloseTo(0, 2)

    // Continuous 200-step curb & oncoming-lane safety sweep across entire parallel park
    for (let i = 0; i <= 200; i++) {
      const p = evaluateParallelParkPose(i / 200)
      const ext = getVehicleLateralExtents(p)
      // Never mounts right curb (+4.30m) and keeps >=0.84m air gap from oncoming traffic (-1.29m)
      expect(ext.maxLatM).toBeLessThan(4.24)
      expect(ext.minLatM).toBeGreaterThan(-0.45)
    }
  })

  it('executes a full Ontario 180° Three-Point Turn with exact RIGHT -> LEFT -> RIGHT -> LEFT signals, D/R shifts, and ZERO curb touches', () => {
    const curbStop = evaluateThreePointTurnPose(0.05)
    const point1 = evaluateThreePointTurnPose(0.22)
    const point2 = evaluateThreePointTurnPose(0.43)
    const point3 = evaluateThreePointTurnPose(0.62)
    const completed180 = evaluateThreePointTurnPose(0.7)
    const rejoinEnd = evaluateThreePointTurnPose(1)

    // Step 0: Stopped at right curb with RIGHT signal
    expect(curbStop.lateralOffsetM).toBeCloseTo(3.18, 2)
    expect(curbStop.speedKmh).toBe(0)
    expect(curbStop.signal).toBe('right')

    // Point 1: Forward full-lock LEFT across road with LEFT signal
    expect(point1.gear).toBe('D')
    expect(point1.signal).toBe('left')
    expect(point1.wheelSteerDeg).toBeLessThan(-30)
    expect(point1.yawOffsetDeg).toBeLessThan(-20)

    // Point 2: Reverse full-lock RIGHT back across road with RIGHT signal
    expect(point2.gear).toBe('R')
    expect(point2.signal).toBe('right')
    expect(point2.wheelSteerDeg).toBeGreaterThan(30)

    // Point 3: Forward LEFT into opposite lane
    expect(point3.gear).toBe('D')
    expect(point3.signal).toBe('left')

    // Completed 180° squarely in opposite lane (-2.15m)
    expect(completed180.yawOffsetDeg).toBe(-180)
    expect(completed180.lateralOffsetM).toBeCloseTo(-2.15, 2)
    expect(completed180.signal).toBe('none')

    // Rejoins route seamlessly at (s=0, lat=+2.15m, yaw=-360° ≡ 0°)
    expect(rejoinEnd.forwardOffsetM).toBeCloseTo(0, 2)
    expect(rejoinEnd.lateralOffsetM).toBeCloseTo(2.15, 2)
    expect(Math.abs(rejoinEnd.yawOffsetDeg % 360)).toBeLessThan(0.01)

    // Continuous 200-step curb safety sweep: NEVER touches left (-4.30m) OR right (+4.30m) curb!
    for (let i = 0; i <= 200; i++) {
      const p = evaluateThreePointTurnPose(i / 200)
      const ext = getVehicleLateralExtents(p)
      expect(ext.minLatM).toBeGreaterThan(-4.15)
      expect(ext.maxLatM).toBeLessThan(4.15)
    }
  })
})
