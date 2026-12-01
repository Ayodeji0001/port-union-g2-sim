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

  it('executes ONE pure Ontario 180° Three-Point Turn with exact RIGHT -> LEFT -> RIGHT -> LEFT signals, D/R shifts, ZERO curb touches, and exits straight in opposite direction', () => {
    const curbStop = evaluateThreePointTurnPose(0.08)
    const signalLeftWait = evaluateThreePointTurnPose(0.16)
    const point1 = evaluateThreePointTurnPose(0.3)
    const point2 = evaluateThreePointTurnPose(0.6)
    const point3 = evaluateThreePointTurnPose(0.84)
    const exitOpposite = evaluateThreePointTurnPose(1)

    // Step 0: Stopped at right curb with RIGHT signal
    expect(curbStop.lateralOffsetM).toBeCloseTo(3.18, 2)
    expect(curbStop.speedKmh).toBe(0)
    expect(curbStop.signal).toBe('right')

    // Step 1a: Signal LEFT while still stopped before rolling
    expect(signalLeftWait.speedKmh).toBe(0)
    expect(signalLeftWait.signal).toBe('left')
    expect(signalLeftWait.wheelSteerDeg).toBeLessThan(-30)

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

    // Exits squarely at 180° opposite in new right-hand lane (-2.15m relative to inbound = +2.15m outbound!)
    expect(exitOpposite.forwardOffsetM).toBeCloseTo(0, 2)
    expect(exitOpposite.lateralOffsetM).toBeCloseTo(-2.15, 2)
    expect(exitOpposite.yawOffsetDeg).toBe(-180)
    expect(exitOpposite.signal).toBe('none')

    // Continuous 200-step curb safety sweep: NEVER touches left (-4.30m) OR right (+4.30m) curb!
    for (let i = 0; i <= 200; i++) {
      const p = evaluateThreePointTurnPose(i / 200)
      const ext = getVehicleLateralExtents(p)
      expect(ext.minLatM).toBeGreaterThan(-4.15)
      expect(ext.maxLatM).toBeLessThan(4.15)
    }
  })
})
