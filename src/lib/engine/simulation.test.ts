import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { decodeRoutesEffect, G2_ROUTES } from '../data/routes'
import { makeProgressStoreMemoryLive, ProgressStore } from '../services/progressStore'
import { buildRouteIndex, formatDistance, haversineM, lerpAngle } from './geo'
import {
  computeReadinessScore,
  SimulationEngine,
  SimulationEngineLive,
  selectBannerCheckpoint,
} from './simulation'
import { computePlayerKinematics, TrafficWorld, TrafficWorldLive } from './traffic'

describe('Port Union G2 Route Schema & Data Integrity', () => {
  it('validates all Port Union routes via Effect Schema', () => {
    const routes = Effect.runSync(decodeRoutesEffect())
    expect(routes.length).toBe(2)
    for (const route of routes) {
      const idx = buildRouteIndex(route.coordinates)
      expect(idx.totalLengthM).toBeGreaterThan(2000)
      for (let i = 1; i < route.checkpoints.length; i++) {
        expect(route.checkpoints[i].distanceM).toBeGreaterThan(route.checkpoints[i - 1].distanceM)
      }
      expect(route.checkpoints[0].distanceM).toBe(0)
      const last = route.checkpoints[route.checkpoints.length - 1]
      expect(Math.abs(last.distanceM - idx.totalLengthM)).toBeLessThan(25)
    }
  })

  it('computes accurate geo distances, shortest-angle bearing lerp, and formatting', () => {
    const dist = haversineM([-79.15242, 43.79715], [-79.154858, 43.797446])
    expect(dist).toBeGreaterThan(180)
    expect(dist).toBeLessThan(240)
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(0, 5)
    expect(formatDistance(1250)).toBe('1.3 km')
    expect(formatDistance(83)).toBe('85 m')
  })

  it('places every STOP/turn dwell checkpoint 10-18m BEFORE the intersection corner vertex', () => {
    // Route A sharp corner vertices (exact cumulative meters):
    // Plaza exit=86.7m, Rylander x Tideswell=260.4m, Durness x Durnford=947.4m,
    // Durnford x Sheppard=1023.6m, Sheppard x Kingston=1430.2m
    const routeA = G2_ROUTES[0]
    const expectedCornersA: Record<string, number> = {
      'r1-rylander-exit': 86.7,
      'r1-tideswell-right': 260.4,
      'r1-durnford-left': 947.4,
      'r1-sheppard-right': 1023.6,
      'r1-kingston-right': 1430.2,
    }
    for (const [id, cornerDist] of Object.entries(expectedCornersA)) {
      const cp = routeA.checkpoints.find((c) => c.id === id)
      expect(cp).toBeDefined()
      if (!cp) continue
      const leadBeforeCorner = cornerDist - cp.distanceM
      expect(leadBeforeCorner).toBeGreaterThanOrEqual(10)
      expect(leadBeforeCorner).toBeLessThanOrEqual(18)
    }

    // Route B sharp corner vertices:
    // Plaza exit=86.7m, Rylander x Tideswell=260.4m, Vandorf x Sheppard=977.8m, Sheppard x Kingston=1867.4m
    const routeB = G2_ROUTES[1]
    const expectedCornersB: Record<string, number> = {
      'r2-rylander-exit': 86.7,
      'r2-tideswell-right': 260.4,
      'r2-sheppard-right': 977.8,
      'r2-kingston-right': 1867.4,
    }
    for (const [id, cornerDist] of Object.entries(expectedCornersB)) {
      const cp = routeB.checkpoints.find((c) => c.id === id)
      expect(cp).toBeDefined()
      if (!cp) continue
      const leadBeforeCorner = cornerDist - cp.distanceM
      expect(leadBeforeCorner).toBeGreaterThanOrEqual(10)
      expect(leadBeforeCorner).toBeLessThanOrEqual(18)
    }
  })
})

describe('Effect-TS SimulationEngine', () => {
  const routeA = G2_ROUTES[0]
  const indexA = buildRouteIndex(routeA.coordinates)

  it('starts parked at 0 km/h in gear P before pressing Drive', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const state = yield* engine.createInitialState(routeA)
      return yield* engine.computeFrame(routeA, indexA, state)
    })
    const frame = Effect.runSync(program.pipe(Effect.provide(SimulationEngineLive)))
    expect(frame.speedKmh).toBe(0)
    expect(frame.gear).toBe('P')
  })

  it('reports 0 km/h while paused at any checkpoint and gear P + completed on Final Park', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const initial = yield* engine.createInitialState(routeA)
      const atSheppard = yield* engine.jumpToCheckpoint(routeA, initial, 'r1-sheppard-lane')
      const sheppardFrame = yield* engine.computeFrame(routeA, indexA, atSheppard)

      const atFinal = yield* engine.jumpToCheckpoint(routeA, initial, 'r1-final-park')
      const finalFrame = yield* engine.computeFrame(routeA, indexA, atFinal)
      return { sheppardFrame, atFinal, finalFrame }
    })
    const { sheppardFrame, atFinal, finalFrame } = Effect.runSync(
      program.pipe(Effect.provide(SimulationEngineLive)),
    )
    expect(sheppardFrame.speedKmh).toBe(0)
    expect(atFinal.completed).toBe(true)
    expect(finalFrame.gear).toBe('P')
    expect(finalFrame.speedKmh).toBe(0)
  })

  it('advances smoothly, triggers 3-sec stop dwell behind stop line, scales dwell by speedMultiplier, and activates Ontario lead signal', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const stopCp = routeA.checkpoints.find((c) => c.id === 'r1-rylander-exit')
      expect(stopCp).toBeDefined()
      const stopDist = stopCp?.distanceM ?? 74

      let state = yield* engine.createInitialState(routeA)
      state = yield* engine.seekDistance(routeA, indexA, state, Math.max(0, stopDist - 35))
      state = { ...state, isPlaying: true, speedMultiplier: 4 }

      const approachFrame = yield* engine.computeFrame(routeA, indexA, state)
      expect(approachFrame.signal).toBe('left')
      expect(approachFrame.nextCheckpoint?.id).toBe('r1-rylander-exit')

      let safety = 0
      while (!state.isDwelling && safety < 200) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: false })
        safety++
      }
      expect(state.isDwelling).toBe(true)
      expect(state.distanceM).toBeCloseTo(stopDist, 0)

      const stopFrame = yield* engine.computeFrame(routeA, indexA, state)
      expect(stopFrame.speedKmh).toBe(0)
      expect(stopFrame.isBraking).toBe(true)
      expect(stopFrame.dwellLabel).toContain('Full 3-Sec Stop')

      // At 4x speedMultiplier, a 3s dwell completes within 1.0s real time (10 ticks of 0.1s)
      for (let i = 0; i < 12; i++) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: false })
      }
      expect(state.isDwelling).toBe(false)
      expect(state.distanceM).toBeGreaterThan(stopDist)
    })

    Effect.runSync(program.pipe(Effect.provide(SimulationEngineLive)))
  })

  it('pauses automatically for Quiz Me checks and updates readiness score', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const stopCp = routeA.checkpoints.find((c) => c.id === 'r1-rylander-exit')
      const stopDist = stopCp?.distanceM ?? 74

      let state = yield* engine.createInitialState(routeA)
      state = yield* engine.seekDistance(routeA, indexA, state, Math.max(0, stopDist - 35))
      state = { ...state, isPlaying: true }

      for (let i = 0; i < 60; i++) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: true })
        if (state.activeQuizCheckpointId) break
      }

      expect(state.activeQuizCheckpointId).toBe('r1-rylander-exit')
      const pausedFrame = yield* engine.computeFrame(routeA, indexA, state)
      expect(pausedFrame.speedKmh).toBe(0)

      state = yield* engine.answerQuiz(routeA, state, 'r1-rylander-exit', 0)
      expect(state.activeQuizCheckpointId).toBeNull()
      expect(state.answeredQuizzes['r1-rylander-exit']?.correct).toBe(true)

      const score = computeReadinessScore(routeA, state.answeredQuizzes)
      expect(score.answeredCount).toBe(1)
      expect(score.correctCount).toBe(1)
      expect(score.percent).toBe(100)
    })

    Effect.runSync(program.pipe(Effect.provide(SimulationEngineLive)))
  })

  it('returns typed RouteNotFoundError when jumping to an unknown checkpoint', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const state = yield* engine.createInitialState(routeA)
      return yield* Effect.either(engine.jumpToCheckpoint(routeA, state, 'non-existent-id'))
    })

    const result = Effect.runSync(program.pipe(Effect.provide(SimulationEngineLive)))
    expect(result._tag).toBe('Left')
    if (result._tag === 'Left') {
      expect(result.left._tag).toBe('RouteNotFoundError')
    }
  })

  it('persists and loads progress via ProgressStore Effect service', () => {
    const program = Effect.gen(function* () {
      const store = yield* ProgressStore
      const initial = yield* store.load()
      expect(initial.visitedCheckpoints).toEqual([])

      yield* store.save({
        answeredQuizzes: { 'r1-uphill-park': { selectedIndex: 2, correct: true } },
        visitedCheckpoints: ['r1-depart', 'r1-uphill-park'],
      })

      const loaded = yield* store.load()
      expect(loaded.answeredQuizzes['r1-uphill-park']?.correct).toBe(true)
      expect(loaded.visitedCheckpoints).toContain('r1-uphill-park')

      yield* store.reset()
      const afterReset = yield* store.load()
      expect(afterReset.visitedCheckpoints).toEqual([])
    })

    Effect.runSync(program.pipe(Effect.provide(makeProgressStoreMemoryLive())))
  })

  it('keeps the player centered in the right lane with smooth transitions, no curb climb, and zero parked-car collisions', () => {
    // 1. Exact lane offset invariants
    const residential = computePlayerKinematics('residential-40', 30, 100, 90, 90, false)
    expect(residential.lateralOffsetM).toBeGreaterThanOrEqual(2.05)
    expect(residential.lateralOffsetM).toBeLessThanOrEqual(2.25)

    // Uphill & parallel parking must hug curb WITHOUT climbing the 4.3m sidewalk edge (car half-width ~0.95m)
    const uphill = computePlayerKinematics('uphill-park', 0, 50, 90, 90, true)
    expect(uphill.wheelSteerDeg).toBe(-32)
    expect(uphill.lateralOffsetM).toBeGreaterThanOrEqual(2.65)
    expect(uphill.lateralOffsetM).toBeLessThanOrEqual(2.95)

    // 4-lane arterial right lane (14.4m road -> right lane center is 5.35m, strictly inside 3.6m..7.2m!)
    const arterial = computePlayerKinematics('arterial-right-lane', 50, 100, 122, 122, false)
    expect(arterial.lateralOffsetM).toBeGreaterThanOrEqual(5.2)
    expect(arterial.lateralOffsetM).toBeLessThanOrEqual(5.5)

    const leftYield = computePlayerKinematics('left-turn-yield', 0, 40, 270, 270, true)
    expect(leftYield.wheelSteerDeg).toBe(0)

    // 2. Sweep entire Route A & Route B: no sudden lateral teleports (>0.9m per 5m), no parked-car overlap (<2.2m),
    // and stays in RIGHT lane on Sheppard Ave E & Kingston Rd (never camping in left passing lane!)
    for (const route of G2_ROUTES) {
      const idx = buildRouteIndex(route.coordinates)
      const program = Effect.gen(function* () {
        const engine = yield* SimulationEngine
        const tw = yield* TrafficWorld
        const base = yield* engine.createInitialState(route)
        let prevOffset: number | null = null

        for (let d = 0; d <= idx.totalLengthM; d += 4) {
          const st = yield* engine.seekDistance(route, idx, base, d)
          const playingSt = { ...st, isPlaying: true }
          const frame = yield* engine.computeFrame(route, idx, playingSt)
          const world = yield* tw.computeWorld(route, idx, 10, d)

          if (prevOffset !== null) {
            expect(Math.abs(frame.lateralOffsetM - prevOffset)).toBeLessThan(0.95)
          }
          prevOffset = frame.lateralOffsetM

          // Never overlap any parked vehicle!
          for (const actor of world.traffic) {
            if (!actor.isParked) continue
            const separationM = haversineM(frame.position, actor.position)
            expect(separationM).toBeGreaterThan(2.25)
          }
        }

        // Check mid-Sheppard right after turning right onto Sheppard (must be in RIGHT curb lane >= 4.8m!)
        const sheppardStart = route.id === 'durness-hill-loop' ? 1090 : 1050
        const shepState = yield* engine.seekDistance(route, idx, base, sheppardStart)
        const shepFrame = yield* engine.computeFrame(route, idx, { ...shepState, isPlaying: true })
        expect(shepFrame.lateralOffsetM).toBeGreaterThanOrEqual(4.8)
      })
      Effect.runSync(
        program.pipe(Effect.provide(SimulationEngineLive), Effect.provide(TrafficWorldLive)),
      )
    }
  })

  it('only shows the TTC Bus nearby alert when the bus is AHEAD of the player, never behind', () => {
    const program = Effect.gen(function* () {
      const tw = yield* TrafficWorld
      // TTC Bus 86 serves Kingston Rd (1450..1702m on Route A, right by the Kingston Rd TTC Bus Shelter at 1585m)
      const aheadWorld = yield* tw.computeWorld(routeA, indexA, 0, 1545) // bus is ~32m AHEAD on Kingston Rd
      const behindWorld = yield* tw.computeWorld(routeA, indexA, 0, 1790) // player already turned onto Rylander; bus is BEHIND
      return { aheadAlert: aheadWorld.nearbyAlert, behindAlert: behindWorld.nearbyAlert }
    })
    const { aheadAlert, behindAlert } = Effect.runSync(
      program.pipe(Effect.provide(TrafficWorldLive)),
    )
    expect(aheadAlert).toContain('TTC Bus')
    expect(behindAlert).toBeNull()
  })

  it('synchronizes banner checkpoint & lane-guidance scene with upcoming maneuver (<130m) and locks during dwell', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      const base = yield* engine.createInitialState(routeA)

      // Approaching Rylander x Tideswell STOP (247m) from 180m (67m ahead -> banner & lane scene MUST preview Tideswell STOP!)
      const approachingState = yield* engine.seekDistance(routeA, indexA, base, 180)
      const approachingFrame = yield* engine.computeFrame(routeA, indexA, {
        ...approachingState,
        isPlaying: true,
      })

      // Dwelling at Rylander x Tideswell STOP (247m) -> MUST stay locked on active STOP checkpoint!
      const dwellState = yield* engine.jumpToCheckpoint(routeA, base, 'r1-tideswell-right')
      const dwellFrame = yield* engine.computeFrame(routeA, indexA, {
        ...dwellState,
        isPlaying: true,
        isDwelling: true,
        dwellRemainingSec: 3,
      })

      return {
        approachingBanner: selectBannerCheckpoint(approachingFrame),
        dwellBanner: selectBannerCheckpoint(dwellFrame),
      }
    })

    const { approachingBanner, dwellBanner } = Effect.runSync(
      program.pipe(Effect.provide(SimulationEngineLive)),
    )
    expect(approachingBanner.id).toBe('r1-tideswell-right')
    expect(approachingBanner.laneScene).toBe('stop-right-turn')
    expect(dwellBanner.id).toBe('r1-tideswell-right')
  })
})
