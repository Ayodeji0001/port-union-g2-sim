import { Effect, Layer, ManagedRuntime } from 'effect'
import { describe, expect, it } from 'vitest'
import { G2_ROUTES } from '../data/routes'
import { computeRouteRoadFurniture } from '../three/worldLayout'
import { buildRouteIndex } from './geo'
import { evaluateScenarioCue } from './scenarioCoach'
import { SimulationEngine, SimulationEngineLive } from './simulation'
import { TrafficWorld, TrafficWorldLive } from './traffic'

describe('Ontario G2 Scenario Coach & Synchronized Traffic Signals', () => {
  const runtime = ManagedRuntime.make(Layer.mergeAll(SimulationEngineLive, TrafficWorldLive))
  const routeA = G2_ROUTES[0]
  const idxA = buildRouteIndex(routeA.coordinates)

  function sampleScenarioAt(distM: number, isDwelling = false, elapsedSec = 10) {
    return runtime.runSync(
      Effect.gen(function* () {
        const eng = yield* SimulationEngine
        const tw = yield* TrafficWorld
        const base = yield* eng.createInitialState(routeA)
        const sought = yield* eng.seekDistance(routeA, idxA, base, distM)
        const state = {
          ...sought,
          isPlaying: true,
          isDwelling,
          dwellRemainingSec: isDwelling ? 2 : 0,
        }
        const frame = yield* eng.computeFrame(routeA, idxA, state)
        const world = yield* tw.computeWorld(routeA, idxA, elapsedSec, distM)
        const cue = evaluateScenarioCue(routeA, frame, world)
        return { frame, world, cue }
      }),
    )
  }

  it('coaches EVERY major Port Union G2 gotcha scenario with exact Ontario sign badges and passing actions', () => {
    expect(sampleScenarioAt(50).cue?.signLabel).toBe('STOP')
    expect(sampleScenarioAt(220).cue?.signLabel).toBe('ALL WAY')
    expect(sampleScenarioAt(340).cue?.signLabel).toBe('SCHOOL 40')
    expect(sampleScenarioAt(670).cue?.signLabel).toBe('HILL PARK')
    expect(sampleScenarioAt(910).cue?.signLabel).toBe('STOP')
    expect(sampleScenarioAt(1088).cue?.signLabel).toBe('STOP → 60')
    expect(sampleScenarioAt(1288, false, 10).cue?.signLabel).toBe('1m BIKE')
    expect(sampleScenarioAt(1355, false, 10).cue?.signLabel).toBe('M·S·B 60')
    expect(sampleScenarioAt(1643).cue?.signLabel).toBe('TTC 86')
    expect(sampleScenarioAt(1803).cue?.signLabel).toBe('60 → 40')
    expect(sampleScenarioAt(2148).cue?.signLabel).toBe('YIELD LEFT')
    expect(sampleScenarioAt(2248).cue?.signLabel).toBe('FINAL BAY')
  })

  it('synchronizes the Sheppard x Kingston traffic signal: AMBER on approach -> RED at stop bar -> GREEN on departure (never runs red!)', () => {
    const approaching = sampleScenarioAt(1468)
    const stopping = sampleScenarioAt(1516, true)
    const departing = sampleScenarioAt(1523, false)

    const lightOf = (w: typeof approaching.world) =>
      w.props.find((p) => p.id === 'light-sheppard-kingston')?.lightState

    expect(lightOf(approaching.world)).toBe('amber')
    expect(approaching.cue?.signLabel).toBe('AMBER')

    expect(lightOf(stopping.world)).toBe('red')
    expect(stopping.cue?.signLabel).toBe('RED LIGHT')

    expect(lightOf(departing.world)).toBe('green')
    expect(departing.cue?.signLabel).toBe('GREEN')
  })

  it('holds Kingston x Rylander traffic signal GREEN during the free-flowing right turn onto Rylander Blvd', () => {
    const turning = sampleScenarioAt(1818)
    const krLight = turning.world.props.find((p) => p.id === 'light-kingston-rylander')?.lightState
    expect(krLight).toBe('green')
  })

  it('coaches Route B accurately: transitions STOP -> 60 to MAX 60 after merging and prioritizes AMBER/RED signals over cyclist cues', () => {
    const routeB = G2_ROUTES[1]
    const idxB = buildRouteIndex(routeB.coordinates)

    const sampleB = (distM: number, isDwelling = false, elapsedSec = 10) =>
      runtime.runSync(
        Effect.gen(function* () {
          const eng = yield* SimulationEngine
          const tw = yield* TrafficWorld
          const base = yield* eng.createInitialState(routeB)
          const sought = yield* eng.seekDistance(routeB, idxB, base, distM)
          const state = {
            ...sought,
            isPlaying: true,
            isDwelling,
            dwellRemainingSec: isDwelling ? 2 : 0,
          }
          const frame = yield* eng.computeFrame(routeB, idxB, state)
          const world = yield* tw.computeWorld(routeB, idxB, elapsedSec, distM)
          return evaluateScenarioCue(routeB, frame, world)
        }),
      )

    // Approaching Vandorf x Sheppard stop bar
    expect(sampleB(1045)?.signLabel).toBe('STOP → 60')
    // Already merged onto 60 km/h Sheppard Ave E (must NOT linger on "Stop Behind Bar"!)
    expect(sampleB(1137)?.signLabel).toBe('MAX 60')
    // Approaching Sheppard x Kingston AMBER signal at 1897m (must outrank cyclist even if cyclist is nearby!)
    expect(sampleB(1897, false, 40)?.signLabel).toBe('AMBER')
    expect(sampleB(1947, true, 40)?.signLabel).toBe('RED LIGHT')

    // Route B dedicated Ontario signage & clean Tideswell x Vandorf intersection pad
    const furniture = computeRouteRoadFurniture()
    const signIds = new Set(furniture.signs.map((s) => s.id))
    expect(signIds.has('max40-vandorf-east')).toBe(true)
    expect(signIds.has('warn-hill-grade-vandorf')).toBe(true)
    expect(signIds.has('warn-stop-ahead-vandorf')).toBe(true)
    expect(signIds.has('max60-sheppard-vandorf')).toBe(true)
    expect(furniture.intersectionPads.some((p) => p.id === 'pad-tideswell-vandorf')).toBe(true)
  })

  it('turns Sheppard x Kingston traffic signal GREEN before departure (never runs red!) and executes authentic Ontario turn signals on lane changes & curb exits', () => {
    // 1. Traffic signal turns GREEN in final 0.7s of dwell BEFORE car releases brakes
    const holdingRed = runtime.runSync(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(routeA, idxA, 20, 1516, {
          isDwelling: true,
          dwellRemainingSec: 1.5,
        })
      }),
    )
    const turningGreenBeforeGo = runtime.runSync(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(routeA, idxA, 21, 1516, {
          isDwelling: true,
          dwellRemainingSec: 0.4,
        })
      }),
    )
    const crossingAfterDwell = runtime.runSync(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(routeA, idxA, 22, 1516.2, {
          isDwelling: false,
          dwellRemainingSec: 0,
          dwellCompletedIds: new Set(['r1-kingston-right']),
        })
      }),
    )
    const skOf = (w: typeof holdingRed) =>
      w.props.find((p) => p.id === 'light-sheppard-kingston')?.lightState
    expect(skOf(holdingRed)).toBe('red')
    expect(skOf(turningGreenBeforeGo)).toBe('green')
    expect(skOf(crossingAfterDwell)).toBe('green')

    // 2. Sheppard Ave E multi-lane change: LEFT signal moving left -> NONE in left lane -> RIGHT signal returning right!
    expect(sampleScenarioAt(1338).frame.signal).toBe('left')
    expect(sampleScenarioAt(1391).frame.signal).toBe('none')
    expect(sampleScenarioAt(1423).frame.signal).toBe('right')
    expect(sampleScenarioAt(1423).cue?.signLabel).toBe('M·S·B RIGHT')

    // 3. Uphill park: signal OFF while parked in P, LEFT signal pulling out, RIGHT signal returning to lane!
    expect(sampleScenarioAt(707, true).frame.signal).toBe('none')
    expect(sampleScenarioAt(718, false).frame.signal).toBe('left')
    expect(sampleScenarioAt(740, false).frame.signal).toBe('right')

    // 4. True out-and-back Three-Point Turn pre-approach on Durnford South: signals RIGHT to pull over to right curb!
    expect(sampleScenarioAt(976, false).frame.signal).toBe('right')
  })
})
