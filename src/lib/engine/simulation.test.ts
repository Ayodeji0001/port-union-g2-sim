import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { decodeRoutesEffect, G2_ROUTES } from '../data/routes'
import { makeProgressStoreMemoryLive, ProgressStore } from '../services/progressStore'
import { buildRouteIndex, formatDistance, haversineM, lerpAngle } from './geo'
import { computeReadinessScore, SimulationEngine, SimulationEngineLive } from './simulation'
import { computePlayerKinematics, TrafficWorld, TrafficWorldLive } from './traffic'

describe('Port Union G2 Route Schema & Data Integrity', () => {
  it('validates all Port Union routes via Effect Schema', () => {
    const routes = Effect.runSync(decodeRoutesEffect())
    expect(routes.length).toBe(2)
    for (const route of routes) {
      const idx = buildRouteIndex(route.coordinates)
      expect(idx.totalLengthM).toBeGreaterThan(2000)
      // Checkpoints must be strictly sorted by distanceM
      for (let i = 1; i < route.checkpoints.length; i++) {
        expect(route.checkpoints[i].distanceM).toBeGreaterThan(route.checkpoints[i - 1].distanceM)
      }
      // Every route starts at 0 and ends near total route length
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

  it('advances smoothly, triggers 3-sec stop dwell behind stop line, and activates Ontario lead signal', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      let state = yield* engine.createInitialState(routeA)
      // Jump to 40m before Rylander exit stop sign (distanceM = 87)
      state = yield* engine.seekDistance(routeA, indexA, state, 45)
      state = { ...state, isPlaying: true }

      const approachFrame = yield* engine.computeFrame(routeA, indexA, state)
      // Within 70m of left turn -> left signal MUST be active
      expect(approachFrame.signal).toBe('left')
      expect(approachFrame.nextCheckpoint?.id).toBe('r1-rylander-exit')

      // Step until dwell triggers at stop sign (87m)
      let safety = 0
      while (!state.isDwelling && safety < 200) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: false })
        safety++
      }
      expect(state.isDwelling).toBe(true)
      expect(state.distanceM).toBeCloseTo(87, 0)

      const stopFrame = yield* engine.computeFrame(routeA, indexA, state)
      expect(stopFrame.speedKmh).toBe(0)
      expect(stopFrame.isBraking).toBe(true)
      expect(stopFrame.dwellLabel).toContain('Full 3-Sec Stop')

      // Step through full 3-second dwell
      for (let i = 0; i < 35; i++) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: false })
      }
      expect(state.isDwelling).toBe(false)
      expect(state.distanceM).toBeGreaterThan(87)
    })

    Effect.runSync(program.pipe(Effect.provide(SimulationEngineLive)))
  })

  it('pauses automatically for Quiz Me checks and updates readiness score', () => {
    const program = Effect.gen(function* () {
      const engine = yield* SimulationEngine
      let state = yield* engine.createInitialState(routeA)
      // Start just before the quiz trigger (87 - 28 = 59m)
      state = yield* engine.seekDistance(routeA, indexA, state, 52)
      state = { ...state, isPlaying: true }

      for (let i = 0; i < 40; i++) {
        state = yield* engine.step(routeA, indexA, state, 0.1, { quizMode: true })
        if (state.activeQuizCheckpointId) break
      }

      expect(state.activeQuizCheckpointId).toBe('r1-rylander-exit')

      // While quiz is active, car stops and does not advance
      const pausedFrame = yield* engine.computeFrame(routeA, indexA, state)
      expect(pausedFrame.speedKmh).toBe(0)

      // Answer correctly (option 0: stop before sidewalk)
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

  it('computes Ontario right-hand lane offsets, uphill left wheel crank, and living 3D world traffic/pedestrians', () => {
    const uphill = computePlayerKinematics('uphill-park', 0, 50, 90, 90, true)
    expect(uphill.wheelSteerDeg).toBe(-32)
    expect(uphill.lateralOffsetM).toBeGreaterThan(2.8)

    const leftYield = computePlayerKinematics('left-turn-yield', 0, 40, 270, 270, true)
    expect(leftYield.wheelSteerDeg).toBe(0)

    const world = Effect.runSync(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(routeA, indexA, 12.5, 1100)
      }).pipe(Effect.provide(TrafficWorldLive)),
    )
    expect(world.traffic.some((v) => v.kind === 'ttc-bus')).toBe(true)
    expect(world.traffic.some((v) => v.isParked)).toBe(true)
    expect(world.pedestrians.length).toBeGreaterThanOrEqual(4)
    expect(world.props.length).toBeGreaterThanOrEqual(4)
  })
})
