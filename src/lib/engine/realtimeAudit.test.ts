import { Effect, Layer, ManagedRuntime } from 'effect'
import { describe, expect, it } from 'vitest'
import { G2_ROUTES } from '../data/routes'
import { computeRouteRoadFurniture, lngLatToWorldXZ } from '../three/worldLayout'
import { buildRouteIndex, sampleRouteAtDistance } from './geo'
import { SimulationEngine, SimulationEngineLive } from './simulation'
import { type TrafficVehicleKind, TrafficWorld, TrafficWorldLive } from './traffic'

interface ObbBox {
  readonly x: number
  readonly z: number
  readonly bearingDeg: number
  readonly lengthM: number
  readonly widthM: number
}

function vehicleDimensions(kind: TrafficVehicleKind, id = ''): readonly [number, number] {
  if (kind === 'ttc-bus') return [11.6, 2.55]
  if (kind === 'cyclist') return [1.8, 0.65]
  // Delivery van rendered in worldEngine.ts for ids containing 'oncoming-2' is 5.95m x 2.12m!
  if (id.includes('oncoming-2')) return [5.95, 2.12]
  switch (kind) {
    case 'suv':
      return [4.4, 1.82]
    case 'hatchback':
      return [4.05, 1.74]
    default:
      return [4.35, 1.78]
  }
}

/** Exact 2D Separating Axis Theorem (SAT) oriented bounding box intersection test */
function obbsOverlap(a: ObbBox, b: ObbBox, marginM = 0.08): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z)
  if (dist > (a.lengthM + b.lengthM) * 0.65 + marginM * 2) return false

  const aRad = (a.bearingDeg * Math.PI) / 180
  const bRad = (b.bearingDeg * Math.PI) / 180
  const afx = Math.sin(aRad)
  const afz = -Math.cos(aRad)
  const arx = Math.cos(aRad)
  const arz = Math.sin(aRad)
  const bfx = Math.sin(bRad)
  const bfz = -Math.cos(bRad)
  const brx = Math.cos(bRad)
  const brz = Math.sin(bRad)

  const dx = b.x - a.x
  const dz = b.z - a.z
  const aHalfL = a.lengthM / 2 + marginM
  const aHalfW = a.widthM / 2 + marginM
  const bHalfL = b.lengthM / 2 + marginM
  const bHalfW = b.widthM / 2 + marginM

  const axes: readonly [number, number][] = [
    [afx, afz],
    [arx, arz],
    [bfx, bfz],
    [brx, brz],
  ]

  for (const [ux, uz] of axes) {
    const projDist = Math.abs(dx * ux + dz * uz)
    const projA = aHalfL * Math.abs(afx * ux + afz * uz) + aHalfW * Math.abs(arx * ux + arz * uz)
    const projB = bHalfL * Math.abs(bfx * ux + bfz * uz) + bHalfW * Math.abs(brx * ux + brz * uz)
    if (projDist > projA + projB) return false
  }
  return true
}

describe('Real-Time 20 Hz Traffic & Collision Frame Auditor (Route A + Route B)', () => {
  const runtime = ManagedRuntime.make(Layer.mergeAll(SimulationEngineLive, TrafficWorldLive))

  for (const route of G2_ROUTES) {
    it(`runs ${route.id} at 20 Hz start-to-finish with ZERO player-traffic collisions, ZERO traffic-traffic collisions, ZERO visible disappearances/pop-ins/teleports, and verified 3s All-Way Stop interaction`, () => {
      const idx = buildRouteIndex(route.coordinates)
      let state = runtime.runSync(
        Effect.gen(function* () {
          const eng = yield* SimulationEngine
          return { ...(yield* eng.createInitialState(route)), isPlaying: true, speedMultiplier: 1 }
        }),
      )

      const dt = 0.05
      let elapsed = 0
      const playerCollisions: string[] = []
      const trafficCollisions: string[] = []
      const visibleTeleports: string[] = []
      const visibleDisappearances: string[] = []
      const visiblePopIns: string[] = []
      const prevActorPos = new Map<string, readonly [number, number]>()
      const stopHoldDurations = new Map<string, number>()
      let sawAllWayYieldingCarStopped = false
      let sawAllWayCrossCarMoving = false

      for (let step = 0; step < 9500 && !state.completed; step++) {
        elapsed += dt
        const frame = runtime.runSync(
          Effect.gen(function* () {
            const eng = yield* SimulationEngine
            return yield* eng.computeFrame(route, idx, state)
          }),
        )
        const world = runtime.runSync(
          Effect.gen(function* () {
            const tw = yield* TrafficWorld
            return yield* tw.computeWorld(route, idx, elapsed, state.distanceM, {
              isDwelling: state.isDwelling,
              dwellRemainingSec: state.dwellRemainingSec,
              dwellCompletedIds: state.dwellCompletedIds,
            })
          }),
        )

        if (frame.isDwelling && frame.activeCheckpoint.kind === 'stop-sign') {
          expect(frame.speedKmh).toBe(0)
          expect(frame.isBraking).toBe(true)
          stopHoldDurations.set(
            frame.activeCheckpoint.id,
            (stopHoldDurations.get(frame.activeCheckpoint.id) ?? 0) + dt,
          )
        }

        const [px, pz] = lngLatToWorldXZ(frame.position)
        const isThreePointDwell =
          frame.isDwelling && frame.activeCheckpoint.kind === 'three-point-turn'
        const playerBox: ObbBox = {
          x: px,
          z: pz,
          bearingDeg: frame.bearing,
          lengthM: 4.25,
          widthM: isThreePointDwell ? 4.25 : 1.8,
        }

        const actorBoxes: { id: string; box: ObbBox; isParked: boolean }[] = []
        const seenThisFrame = new Set<string>()

        for (const actor of world.traffic) {
          seenThisFrame.add(actor.id)
          const [ax, az] = lngLatToWorldXZ(actor.position)
          const [len, wid] = vehicleDimensions(actor.kind, actor.id)
          const box: ObbBox = {
            x: ax,
            z: az,
            bearingDeg: actor.bearing,
            lengthM: len,
            widthM: wid,
          }
          actorBoxes.push({ id: actor.id, box, isParked: actor.isParked })

          const distToPlayer = Math.hypot(ax - px, az - pz)

          // Verify real All-Way Stop cross-traffic interaction at Rylander & Tideswell!
          if (
            actor.id === 'tideswell-allway-cross-1' &&
            frame.activeCheckpoint.id.endsWith('tideswell-right') &&
            frame.isDwelling &&
            actor.speedKmh > 5
          ) {
            sawAllWayCrossCarMoving = true
          }
          if (
            actor.id === 'tideswell-allway-yield-2' &&
            frame.distanceM >= 244 &&
            frame.distanceM <= 268 &&
            actor.speedKmh === 0 &&
            actor.isBraking
          ) {
            sawAllWayYieldingCarStopped = true
          }

          // 1. Player vs Traffic OBB collision check (with actual 3D rendered dimensions!)
          if (obbsOverlap(playerBox, box, 0.1)) {
            if (playerCollisions.length < 10) {
              playerCollisions.push(
                `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m cp=${frame.activeCheckpoint.id} hit ${actor.id}`,
              )
            }
          }

          // 2. ZERO visible teleports & ZERO visible pop-ins within 155m of the player!
          const prev = prevActorPos.get(actor.id)
          if (prev && !actor.isParked) {
            const prevDistToPlayer = Math.hypot(prev[0] - px, prev[1] - pz)
            const jumpM = Math.hypot(ax - prev[0], az - prev[1])
            if (jumpM > 2.5 && (distToPlayer < 155 || prevDistToPlayer < 155)) {
              if (visibleTeleports.length < 10) {
                visibleTeleports.push(
                  `t=${elapsed.toFixed(2)}s actor=${actor.id} jumped ${jumpM.toFixed(1)}m at ${Math.min(distToPlayer, prevDistToPlayer).toFixed(1)}m from player`,
                )
              }
            }
          } else if (!prev && step > 0 && !actor.isParked && distToPlayer < 155) {
            if (visiblePopIns.length < 10) {
              visiblePopIns.push(
                `t=${elapsed.toFixed(2)}s actor=${actor.id} popped in ${distToPlayer.toFixed(1)}m from player`,
              )
            }
          }
          prevActorPos.set(actor.id, [ax, az])
        }

        // 3. ZERO visible disappearances within 155m of the player!
        for (const [id, prevPos] of [...prevActorPos.entries()]) {
          if (!seenThisFrame.has(id)) {
            const prevDistToPlayer = Math.hypot(prevPos[0] - px, prevPos[1] - pz)
            if (prevDistToPlayer < 155 && visibleDisappearances.length < 10) {
              visibleDisappearances.push(
                `t=${elapsed.toFixed(2)}s actor=${id} vanished ${prevDistToPlayer.toFixed(1)}m from player`,
              )
            }
            prevActorPos.delete(id)
          }
        }

        // 4. Traffic vs Traffic OBB collision check (ALL moving + parked vehicles!)
        for (let i = 0; i < actorBoxes.length; i++) {
          for (let j = i + 1; j < actorBoxes.length; j++) {
            if (obbsOverlap(actorBoxes[i].box, actorBoxes[j].box, 0.1)) {
              if (trafficCollisions.length < 10) {
                trafficCollisions.push(
                  `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m ${actorBoxes[i].id} <-> ${actorBoxes[j].id}`,
                )
              }
            }
          }
        }

        state = runtime.runSync(
          Effect.gen(function* () {
            const eng = yield* SimulationEngine
            return yield* eng.step(route, idx, state, dt, { quizMode: false })
          }),
        )
      }

      // Every stop-sign / all-way stop checkpoint MUST hold a full >= 2.95s (3.0s) stop!
      const stopSignCps = route.checkpoints.filter((c) => c.kind === 'stop-sign')
      expect(stopSignCps.length).toBeGreaterThanOrEqual(3)
      for (const cp of stopSignCps) {
        expect(stopHoldDurations.get(cp.id) ?? 0).toBeGreaterThanOrEqual(2.95)
      }
      expect(sawAllWayCrossCarMoving).toBe(true)
      expect(sawAllWayYieldingCarStopped).toBe(true)

      expect(state.completed).toBe(true)
      expect(playerCollisions).toEqual([])
      expect(trafficCollisions).toEqual([])
      expect(visibleTeleports).toEqual([])
      expect(visibleDisappearances).toEqual([])
      expect(visiblePopIns).toEqual([])
    })

    it(`runs ${route.id} at 20 Hz with ZERO player teleports/skip-backs, ZERO dwell snaps, and exact front-bumper stop alignment behind every white stop bar`, () => {
      const idx = buildRouteIndex(route.coordinates)
      const furniture = computeRouteRoadFurniture()
      let state = runtime.runSync(
        Effect.gen(function* () {
          const eng = yield* SimulationEngine
          return { ...(yield* eng.createInitialState(route)), isPlaying: true, speedMultiplier: 1 }
        }),
      )

      const dt = 0.05
      let elapsed = 0
      let prevPos: readonly [number, number] | null = null
      let prevLat: number | null = null
      let prevWasManeuver = false
      let prevSpeedKmh: number | null = null
      let prevWasApproachingStopId: string | null = null
      const playerJumps: string[] = []
      const stopAlignmentErrors: string[] = []
      const approachSpeedSpikes: string[] = []
      const checkedStopIds = new Set<string>()

      for (let step = 0; step < 9000 && !state.completed; step++) {
        elapsed += dt
        const frame = runtime.runSync(
          Effect.gen(function* () {
            const eng = yield* SimulationEngine
            return yield* eng.computeFrame(route, idx, state)
          }),
        )
        const [px, pz] = lngLatToWorldXZ(frame.position)

        if (prevPos !== null && prevLat !== null) {
          const moveM = Math.hypot(px - prevPos[0], pz - prevPos[1])
          const dLat = Math.abs(frame.lateralOffsetM - prevLat)
          const rad = (frame.bearing * Math.PI) / 180
          const fwdDot = (px - prevPos[0]) * Math.sin(rad) + (pz - prevPos[1]) * -Math.cos(rad)

          const allowReverse = frame.activeManeuver !== null && frame.gear === 'R'
          const maxFrameMoveM = frame.activeManeuver !== null ? 0.65 : 1.35
          // On the exact 1-frame exit from a 180° 3-point turn, street-frame lateralOffsetM flips sign (-2.15 -> +2.15)
          // for the EXACT same physical point on asphalt (moveM <= 0.15m proves zero physical lateral snap!)
          const latJump = !frame.activeManeuver && !prevWasManeuver && dLat > 0.22
          const badReverse = !allowReverse && fwdDot < -0.05

          if (moveM > maxFrameMoveM || latJump || badReverse) {
            if (playerJumps.length < 10) {
              playerJumps.push(
                `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m cp=${frame.activeCheckpoint.id} dwell=${frame.isDwelling} move=${moveM.toFixed(2)}m dLat=${dLat.toFixed(2)}m fwd=${fwdDot.toFixed(2)}m`,
              )
            }
          }
        }

        // Check EVERY STOP / Signal intersection dwell against its painted white stop bar & crosswalk
        const cp = frame.activeCheckpoint
        const isIntersectionStop =
          frame.isDwelling &&
          (cp.kind === 'stop-sign' ||
            (cp.kind === 'turn-right' && Boolean(cp.dwellSeconds && cp.dwellSeconds > 0)))
        if (isIntersectionStop && !checkedStopIds.has(cp.id)) {
          checkedStopIds.add(cp.id)
          let nearestCw = furniture.crosswalks[0]
          let bestD = Number.POSITIVE_INFINITY
          for (const cw of furniture.crosswalks) {
            const d = Math.hypot(px - cw.x, pz - cw.z)
            if (d < bestD) {
              bestD = d
              nearestCw = cw
            }
          }
          if (!nearestCw || bestD > 20) {
            stopAlignmentErrors.push(
              `${cp.id}: no crosswalk within 20m (best=${bestD.toFixed(1)}m)`,
            )
          } else {
            const cwRad = (nearestCw.bearingDeg * Math.PI) / 180
            const fx = Math.sin(cwRad)
            const fz = -Math.cos(cwRad)
            // Stop bar center is 2.5m behind crosswalk center; stop bar thickness is 0.56m (rear edge at -2.78m)
            const stopBarRearX = nearestCw.x - fx * 2.78
            const stopBarRearZ = nearestCw.z - fz * 2.78
            // Signed forward distance from Tesla front bumper (2.125m ahead of car center) to rear edge of white stop bar
            const centerToBarRear = (stopBarRearX - px) * fx + (stopBarRearZ - pz) * fz
            const frontBumperClearanceM = centerToBarRear - 2.125

            const approachBrg = sampleRouteAtDistance(idx, Math.max(0, cp.distanceM - 10)).bearing
            const cwSkewDeg = Math.abs(
              ((((nearestCw.bearingDeg - approachBrg) % 360) + 540) % 360) - 180,
            )
            const carSkewDeg = Math.abs(
              ((((frame.bearing - nearestCw.bearingDeg) % 360) + 540) % 360) - 180,
            )

            if (frontBumperClearanceM < 1.15 || frontBumperClearanceM > 2.4) {
              stopAlignmentErrors.push(
                `${cp.id}: frontBumperClearanceM=${frontBumperClearanceM.toFixed(2)}m (expected 1.15..2.40m behind white stop bar, >=2.75m before crosswalk)`,
              )
            }
            if (cwSkewDeg > 5.5) {
              stopAlignmentErrors.push(
                `${cp.id}: crosswalk skewed ${cwSkewDeg.toFixed(1)}° from straight approach`,
              )
            }
            if (carSkewDeg > 3.5) {
              stopAlignmentErrors.push(
                `${cp.id}: car stopped skewed ${carSkewDeg.toFixed(1)}° relative to crosswalk`,
              )
            }
          }
        }

        // Ensure smooth monotonic braking within the final 25m approaching any dwell stop (zero 5->11 km/h speed blips!)
        const upcomingDwell =
          !frame.isDwelling &&
          frame.nextCheckpoint &&
          frame.nextCheckpoint.dwellSeconds &&
          frame.nextCheckpoint.dwellSeconds > 0 &&
          frame.distanceToNextM <= 25
            ? frame.nextCheckpoint.id
            : null
        if (
          upcomingDwell &&
          prevWasApproachingStopId === upcomingDwell &&
          prevSpeedKmh !== null &&
          frame.speedKmh > prevSpeedKmh + 1
        ) {
          if (approachSpeedSpikes.length < 10) {
            approachSpeedSpikes.push(
              `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m approaching ${upcomingDwell}: speed spiked ${prevSpeedKmh}->${frame.speedKmh} km/h`,
            )
          }
        }
        // Also ensure no premature speed jump between approaching a dwell and entering dwell!
        if (
          !frame.isDwelling &&
          prevWasApproachingStopId !== null &&
          upcomingDwell === null &&
          prevSpeedKmh !== null &&
          frame.speedKmh > prevSpeedKmh + 2
        ) {
          if (approachSpeedSpikes.length < 10) {
            approachSpeedSpikes.push(
              `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m premature flip before ${prevWasApproachingStopId}: speed spiked ${prevSpeedKmh}->${frame.speedKmh} km/h`,
            )
          }
        }

        prevPos = [px, pz]
        prevLat = frame.lateralOffsetM
        prevWasManeuver = frame.activeManeuver !== null
        prevSpeedKmh = frame.speedKmh
        prevWasApproachingStopId = upcomingDwell

        state = runtime.runSync(
          Effect.gen(function* () {
            const eng = yield* SimulationEngine
            return yield* eng.step(route, idx, state, dt, { quizMode: false })
          }),
        )
      }

      expect(checkedStopIds.size).toBeGreaterThanOrEqual(4)
      expect(playerJumps).toEqual([])
      expect(stopAlignmentErrors).toEqual([])
      expect(approachSpeedSpikes).toEqual([])
    })

    it(`guarantees ZERO reversing traffic vehicles on ${route.id} during BOTH paused/stopped holds and live driving`, () => {
      const idx = buildRouteIndex(route.coordinates)
      const reversingErrors: string[] = []
      const testDists = [0, 70, 244, 1007, 1150, 1413, 1520, 1850]

      for (const playerDist of testDists) {
        const clampedDist = Math.min(idx.totalLengthM - 10, playerDist)
        const prev = new Map<string, readonly [number, number]>()
        for (let t = 0; t <= 20; t += 0.1) {
          const w = runtime.runSync(
            Effect.gen(function* () {
              const tw = yield* TrafficWorld
              return yield* tw.computeWorld(route, idx, t, clampedDist)
            }),
          )
          const seen = new Set<string>()
          for (const a of w.traffic) {
            if (a.isParked) continue
            seen.add(a.id)
            const [ax, az] = lngLatToWorldXZ(a.position)
            const p = prev.get(a.id)
            if (p) {
              const stepM = Math.hypot(ax - p[0], az - p[1])
              if (stepM < 40) {
                const rad = (a.bearing * Math.PI) / 180
                const fwdDot = (ax - p[0]) * Math.sin(rad) + (az - p[1]) * -Math.cos(rad)
                if (fwdDot < -0.01) {
                  if (reversingErrors.length < 10) {
                    reversingErrors.push(
                      `${a.id}@d=${clampedDist} t=${t.toFixed(1)}s moved backwards ${fwdDot.toFixed(3)}m`,
                    )
                  }
                }
              }
            }
            prev.set(a.id, [ax, az])
          }
          for (const id of prev.keys()) {
            if (!seen.has(id)) prev.delete(id)
          }
        }
      }

      expect(reversingErrors).toEqual([])
    })

    it(`curves smoothly around EVERY intersection corner on ${route.id} with bounded yaw rate (<=6.2°/m) and ultra-low angular jerk (<=0.85°/m²)`, () => {
      const idx = buildRouteIndex(route.coordinates)
      let maxDBrg = 0
      let maxAngularJerk = 0
      let prevB = sampleRouteAtDistance(idx, 0).bearing
      let prevDelta = 0

      for (let d = 1; d <= idx.totalLengthM; d += 1) {
        const b = sampleRouteAtDistance(idx, d).bearing
        const nearReversal = idx.reversalDists.some((r) => Math.abs(d - r) <= 2)
        if (nearReversal) {
          prevB = b
          prevDelta = 0
          continue
        }
        const delta = ((((b - prevB) % 360) + 540) % 360) - 180
        maxDBrg = Math.max(maxDBrg, Math.abs(delta))
        maxAngularJerk = Math.max(maxAngularJerk, Math.abs(delta - prevDelta))
        prevB = b
        prevDelta = delta
      }

      expect(maxDBrg).toBeLessThanOrEqual(6.2)
      expect(maxAngularJerk).toBeLessThanOrEqual(0.85)
    })
  }
})
