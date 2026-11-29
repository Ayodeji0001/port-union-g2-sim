import { Effect, Layer, ManagedRuntime } from 'effect'
import { describe, expect, it } from 'vitest'
import { G2_ROUTES } from '../data/routes'
import { lngLatToWorldXZ } from '../three/worldLayout'
import { buildRouteIndex } from './geo'
import { SimulationEngine, SimulationEngineLive } from './simulation'
import { type TrafficVehicleKind, TrafficWorld, TrafficWorldLive } from './traffic'

interface ObbBox {
  readonly x: number
  readonly z: number
  readonly bearingDeg: number
  readonly lengthM: number
  readonly widthM: number
}

function vehicleDimensions(kind: TrafficVehicleKind): readonly [number, number] {
  switch (kind) {
    case 'ttc-bus':
      return [11.2, 2.5]
    case 'cyclist':
      return [1.8, 0.65]
    case 'suv':
      return [4.4, 1.8]
    case 'hatchback':
      return [4.05, 1.72]
    default:
      return [4.35, 1.76]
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
    it(`runs ${route.id} at 20 Hz start-to-finish with ZERO player-traffic collisions, ZERO traffic-traffic collisions, and ZERO mid-road teleports`, () => {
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
      const midRoadTeleports: string[] = []
      const prevActorPos = new Map<string, readonly [number, number]>()

      for (let step = 0; step < 9000 && !state.completed; step++) {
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
            return yield* tw.computeWorld(route, idx, elapsed, state.distanceM)
          }),
        )

        const [px, pz] = lngLatToWorldXZ(frame.position)
        // During 3-point turn dwell the player car sweeps sideways across the road, so use conservative bounding radius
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
          const [len, wid] = vehicleDimensions(actor.kind)
          const box: ObbBox = {
            x: ax,
            z: az,
            bearingDeg: actor.bearing,
            lengthM: len,
            widthM: wid,
          }
          actorBoxes.push({ id: actor.id, box, isParked: actor.isParked })

          // 1. Player vs Traffic OBB collision check
          if (obbsOverlap(playerBox, box, 0.1)) {
            if (playerCollisions.length < 10) {
              playerCollisions.push(
                `t=${elapsed.toFixed(2)}s d=${frame.distanceM.toFixed(1)}m cp=${frame.activeCheckpoint.id} hit ${actor.id}`,
              )
            }
          }

          // 2. Mid-road teleport check on consecutive frames (clean corridor wrap is >75m from end back to start)
          const prev = prevActorPos.get(actor.id)
          if (prev && !actor.isParked) {
            const jumpM = Math.hypot(ax - prev[0], az - prev[1])
            if (jumpM > 3.5 && jumpM < 75) {
              if (midRoadTeleports.length < 10) {
                midRoadTeleports.push(
                  `t=${elapsed.toFixed(2)}s actor=${actor.id} jumped ${jumpM.toFixed(1)}m at d=${frame.distanceM.toFixed(1)}m`,
                )
              }
            }
          }
          prevActorPos.set(actor.id, [ax, az])
        }

        // Prune exited actors so clean corridor exits aren't compared across gaps
        for (const id of prevActorPos.keys()) {
          if (!seenThisFrame.has(id)) prevActorPos.delete(id)
        }

        // 3. Traffic vs Traffic OBB collision check
        for (let i = 0; i < actorBoxes.length; i++) {
          for (let j = i + 1; j < actorBoxes.length; j++) {
            if (obbsOverlap(actorBoxes[i].box, actorBoxes[j].box, 0.1)) {
              if (trafficCollisions.length < 10) {
                trafficCollisions.push(
                  `t=${elapsed.toFixed(2)}s ${actorBoxes[i].id} <-> ${actorBoxes[j].id}`,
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

      expect(state.completed).toBe(true)
      expect(playerCollisions).toEqual([])
      expect(trafficCollisions).toEqual([])
      expect(midRoadTeleports).toEqual([])
    })
  }
})
