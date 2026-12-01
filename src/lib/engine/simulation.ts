import { Context, Effect, Layer } from 'effect'
import type {
  CoordTuple,
  G2Route,
  Gear,
  QuizAnswerRecord,
  RouteCheckpoint,
  TurnSignal,
} from '../domain/schema'
import { RouteNotFoundError } from '../domain/schema'
import { bearingDeg, type RouteIndex, sampleRouteAtDistance } from './geo'
import { evaluateActiveManeuverPose, type ManeuverPose } from './maneuverChoreography'
import { computePlayerKinematics, offsetLateral } from './traffic'

export interface SimMachineState {
  readonly distanceM: number
  readonly isPlaying: boolean
  readonly speedMultiplier: number
  readonly isDwelling: boolean
  readonly dwellRemainingSec: number
  readonly dwellCompletedIds: ReadonlySet<string>
  readonly activeQuizCheckpointId: string | null
  readonly answeredQuizzes: Readonly<Record<string, QuizAnswerRecord>>
  readonly visitedCheckpoints: ReadonlySet<string>
  readonly completed: boolean
}

export interface SimFrame {
  readonly distanceM: number
  readonly totalDistanceM: number
  readonly progress: number
  readonly position: CoordTuple
  readonly roadCenterPosition: CoordTuple
  readonly bearing: number
  readonly wheelSteerDeg: number
  readonly lateralOffsetM: number
  readonly speedKmh: number
  readonly speedLimitKmh: number
  readonly signal: TurnSignal
  readonly isBraking: boolean
  readonly gear: Gear
  readonly activeCheckpoint: RouteCheckpoint
  readonly nextCheckpoint: RouteCheckpoint | null
  readonly distanceToNextM: number
  readonly isDwelling: boolean
  readonly dwellRemainingSec: number
  readonly dwellLabel: string | null
  /** Active real-time maneuver choreography pose during Parallel Park & Three-Point Turn */
  readonly activeManeuver: ManeuverPose | null
  readonly completedCoords: readonly CoordTuple[]
  readonly remainingCoords: readonly CoordTuple[]
}

export interface StepOptions {
  readonly quizMode: boolean
}

export interface SimulationEngineShape {
  readonly createInitialState: (
    route: G2Route,
    answeredQuizzes?: Readonly<Record<string, QuizAnswerRecord>>,
  ) => Effect.Effect<SimMachineState>
  readonly step: (
    route: G2Route,
    index: RouteIndex,
    state: SimMachineState,
    deltaSec: number,
    options: StepOptions,
  ) => Effect.Effect<SimMachineState>
  readonly jumpToCheckpoint: (
    route: G2Route,
    state: SimMachineState,
    checkpointId: string,
  ) => Effect.Effect<SimMachineState, RouteNotFoundError>
  readonly seekDistance: (
    route: G2Route,
    index: RouteIndex,
    state: SimMachineState,
    distanceM: number,
  ) => Effect.Effect<SimMachineState>
  readonly answerQuiz: (
    route: G2Route,
    state: SimMachineState,
    checkpointId: string,
    selectedIndex: 0 | 1 | 2,
  ) => Effect.Effect<SimMachineState, RouteNotFoundError>
  readonly computeFrame: (
    route: G2Route,
    index: RouteIndex,
    state: SimMachineState,
  ) => Effect.Effect<SimFrame>
}

export class SimulationEngine extends Context.Tag('SimulationEngine')<
  SimulationEngine,
  SimulationEngineShape
>() {}

export function getCheckpointContext(
  checkpoints: readonly RouteCheckpoint[],
  distanceM: number,
): {
  readonly prev: RouteCheckpoint | null
  readonly active: RouteCheckpoint
  readonly next: RouteCheckpoint | null
  readonly distanceToNextM: number
} {
  let prev: RouteCheckpoint | null = null
  let active = checkpoints[0]
  let next: RouteCheckpoint | null = checkpoints[1] ?? null

  for (let i = 0; i < checkpoints.length; i++) {
    if (distanceM >= checkpoints[i].distanceM) {
      prev = i > 0 ? checkpoints[i - 1] : null
      active = checkpoints[i]
      next = checkpoints[i + 1] ?? null
    } else {
      break
    }
  }

  const distanceToNextM = next ? Math.max(0, next.distanceM - distanceM) : 0
  return { prev, active, next, distanceToNextM }
}

function computeSmoothedKinematics(
  route: G2Route,
  distanceM: number,
  bearingNow: number,
  bearingAhead: number,
  isDwelling: boolean,
): { readonly lateralOffsetM: number; readonly wheelSteerDeg: number } {
  const ctx = getCheckpointContext(route.checkpoints, distanceM)
  const distSinceActive = Math.max(0, distanceM - ctx.active.distanceM)
  const cur = computePlayerKinematics(
    ctx.active.laneScene,
    distSinceActive,
    ctx.distanceToNextM,
    bearingNow,
    bearingAhead,
    isDwelling,
    ctx.active.speedLimitKmh,
  )

  let lateralOffsetM = cur.lateralOffsetM

  // 1. Smoothly blend lane offsets across road-width / lane-scene transitions (ZERO dwell teleports or skip-backs!)
  // NOTE: Intentionally independent of `isDwelling` so flipping dwell true<->false NEVER causes a lateral jump!
  const isBypassScene =
    ctx.active.laneScene === 'parallel-park' || ctx.active.laneScene === 'uphill-park'
  if (ctx.prev && !isBypassScene) {
    const prevBase = computePlayerKinematics(
      ctx.prev.laneScene,
      Math.max(50, ctx.active.distanceM - ctx.prev.distanceM),
      0,
      bearingNow,
      bearingAhead,
      false,
      ctx.prev.speedLimitKmh,
    )
    // When turning right from a 2-lane street (<=2.3m) onto a 4-lane arterial (>=4.5m),
    // wait until AFTER rounding the corner apex (16m) before expanding into the 5.35m curb lane!
    const isTwoToFourLane = prevBase.lateralOffsetM <= 2.4 && cur.lateralOffsetM >= 4.5
    const blendStart = isTwoToFourLane ? 16 : 0
    const blendSpan = isTwoToFourLane ? 34 : 36
    if (distSinceActive < blendStart + blendSpan) {
      const rawT = Math.max(0, Math.min(1, (distSinceActive - blendStart) / blendSpan))
      const blend = rawT * rawT * (3 - 2 * rawT)
      lateralOffsetM =
        prevBase.lateralOffsetM + (cur.lateralOffsetM - prevBase.lateralOffsetM) * blend
    }
  }

  // 2. Smooth pre-approach lateral alignment for Parallel Park (0.86m side-by-side lane),
  //    Three-Point Turn (3.18m right curb stop), and Uphill Park (2.78m right curb stop) — ZERO entry snaps!
  if (ctx.next) {
    if (ctx.next.laneScene === 'parallel-park' && ctx.distanceToNextM < 22) {
      const rawT = Math.max(0, Math.min(1, (22 - ctx.distanceToNextM) / 22))
      const align = rawT * rawT * (3 - 2 * rawT)
      lateralOffsetM = lateralOffsetM + (0.78 - lateralOffsetM) * align
    } else if (ctx.next.laneScene === 'three-point-turn' && ctx.distanceToNextM < 24) {
      const rawT = Math.max(0, Math.min(1, (24 - ctx.distanceToNextM) / 24))
      const pullIn = rawT * rawT * (3 - 2 * rawT)
      lateralOffsetM = lateralOffsetM + (3.05 - lateralOffsetM) * pullIn
    } else if (ctx.next.laneScene === 'uphill-park' && ctx.distanceToNextM < 18) {
      const rawT = Math.max(0, Math.min(1, (18 - ctx.distanceToNextM) / 18))
      const pullIn = rawT * rawT * (3 - 2 * rawT)
      lateralOffsetM = lateralOffsetM + (2.78 - lateralOffsetM) * pullIn
    }
  }

  // 3. Keep all 4 tires strictly inside asphalt around sharp free-flowing 90° residential right turns (e.g. Tideswell -> Durness)
  //    Independent of isDwelling so ZERO lateral jump ever occurs on stop signs!
  const rightTurnDelta = ((((bearingAhead - bearingNow) % 360) + 540) % 360) - 180
  if (
    !isBypassScene &&
    !ctx.active.dwellSeconds &&
    lateralOffsetM > 1.8 &&
    lateralOffsetM < 2.6 &&
    rightTurnDelta > 26
  ) {
    const ease = Math.min(1, (rightTurnDelta - 26) / 38)
    lateralOffsetM -= ease * 0.45
  }

  return {
    lateralOffsetM,
    wheelSteerDeg: cur.wheelSteerDeg,
  }
}

export function offsetPathIntoRightLane(
  route: G2Route,
  index: RouteIndex,
  fromDistM: number,
  toDistM: number,
  stepM = 14,
): CoordTuple[] {
  const out: CoordTuple[] = []
  const start = Math.max(0, Math.min(index.totalLengthM, fromDistM))
  const end = Math.max(start, Math.min(index.totalLengthM, toDistM))
  for (let d = start; d < end; d += stepM) {
    const s = sampleRouteAtDistance(index, d)
    const { lateralOffsetM } = computeSmoothedKinematics(route, d, s.bearing, s.bearing, false)
    out.push(offsetLateral(s.position, s.bearing, lateralOffsetM))
  }
  const endSample = sampleRouteAtDistance(index, end)
  const endKin = computeSmoothedKinematics(route, end, endSample.bearing, endSample.bearing, false)
  out.push(offsetLateral(endSample.position, endSample.bearing, endKin.lateralOffsetM))
  if (out.length === 1) {
    const nextPt = sampleRouteAtDistance(index, Math.min(index.totalLengthM, end + 1)).position
    const brg = bearingDeg(endSample.position, nextPt)
    out.push(offsetLateral(nextPt, brg, endKin.lateralOffsetM))
  }
  return out
}

function computeFrameSync(route: G2Route, index: RouteIndex, state: SimMachineState): SimFrame {
  const { position: roadCenterPosition, bearing } = sampleRouteAtDistance(index, state.distanceM)
  const aheadSample = sampleRouteAtDistance(
    index,
    Math.min(index.totalLengthM, state.distanceM + 20),
  )
  const { active, next, distanceToNextM } = getCheckpointContext(route.checkpoints, state.distanceM)

  const distSinceActive = Math.max(0, state.distanceM - active.distanceM)
  const activeManeuver = evaluateActiveManeuverPose(
    active.kind,
    active.dwellSeconds,
    state.dwellRemainingSec,
    state.isDwelling,
  )

  const baseKin = computeSmoothedKinematics(
    route,
    state.distanceM,
    bearing,
    aheadSample.bearing,
    state.isDwelling,
  )

  let lateralOffsetM = baseKin.lateralOffsetM
  let wheelSteerDeg = baseKin.wheelSteerDeg
  let finalBearing = bearing
  let position = offsetLateral(roadCenterPosition, bearing, lateralOffsetM)

  if (activeManeuver) {
    // Project maneuver pose strictly along the straight inbound street vector so 180° out-and-back
    // three-point turns advance cleanly into the road ahead of the reversal vertex (never folding backward!)
    const originDist =
      active.kind === 'three-point-turn' ? Math.max(0, state.distanceM - 0.5) : state.distanceM
    const origin = sampleRouteAtDistance(index, originDist)
    const forwardAxisBrg = (origin.bearing + 270) % 360
    const anchorPos =
      active.kind === 'three-point-turn'
        ? sampleRouteAtDistance(index, state.distanceM).position
        : origin.position
    const fwdPos = offsetLateral(anchorPos, forwardAxisBrg, activeManeuver.forwardOffsetM)
    lateralOffsetM = activeManeuver.lateralOffsetM
    wheelSteerDeg = activeManeuver.wheelSteerDeg
    finalBearing = (((origin.bearing + activeManeuver.yawOffsetDeg) % 360) + 360) % 360
    position = offsetLateral(fwdPos, origin.bearing, lateralOffsetM)
  }

  const completedCoords = offsetPathIntoRightLane(route, index, 0, state.distanceM, 18)
  const remainingCoords = offsetPathIntoRightLane(
    route,
    index,
    state.distanceM,
    index.totalLengthM,
    14,
  )
  let targetSpeed = active.idealSpeedKmh
  let isBraking = false
  let signal: TurnSignal = 'none'
  let gear: Gear = 'D'

  if (state.activeQuizCheckpointId !== null) {
    targetSpeed = 0
    isBraking = true
    gear = 'D'
    signal = next?.signal ?? active.signal
  } else if (state.completed || active.kind === 'arrive-park') {
    targetSpeed = 0
    isBraking = true
    gear = 'P'
    signal = 'none'
  } else if (!state.isPlaying && state.distanceM === 0) {
    targetSpeed = 0
    isBraking = false
    gear = 'P'
    signal = 'none'
  } else if (activeManeuver) {
    // Full real-time Parallel Park / Three-Point Turn choreography drives speed, gear, signal & brakes!
    targetSpeed = state.isPlaying ? activeManeuver.speedKmh : 0
    isBraking = activeManeuver.isBraking || !state.isPlaying
    gear = activeManeuver.gear
    signal = activeManeuver.signal
  } else if (!state.isPlaying) {
    targetSpeed = 0
    isBraking = false
    gear = active.dwellGear ?? 'D'
    signal = next && next.signal !== 'none' && distanceToNextM <= 55 ? next.signal : active.signal
  } else if (state.isDwelling) {
    targetSpeed = 0
    isBraking = true
    gear = active.dwellGear ?? 'D'
    // While parked in Park (P) during Uphill Park, turn signal is cancelled (not blinking right at curb!)
    signal = active.kind === 'uphill-park' ? 'none' : active.signal
  } else {
    if (distSinceActive < 48 && (active.dwellSeconds || active.kind.startsWith('turn'))) {
      // Natural smooth pedal acceleration from standstill (v(d) ~ sqrt curve, zero sudden 0 -> 14 km/h lunge!)
      const u = Math.max(0, Math.min(1, distSinceActive / 48))
      const accelCurve = 0.14 + 0.86 * Math.sqrt(u)
      targetSpeed = Math.round(active.idealSpeedKmh * accelCurve)
    }

    if (next) {
      const needsStop = Boolean(next.dwellSeconds && next.dwellSeconds > 0)
      const needsSlowTurn =
        next.kind === 'turn-right' || next.kind === 'turn-left' || next.kind === 'arrive-park'

      if (needsStop && distanceToNextM < 70) {
        // Real Newtonian constant-deceleration braking curve: v(d) = sqrt(2*a*d) down to gentle 4 km/h creep!
        const frac = Math.max(0, Math.min(1, distanceToNextM / 70))
        const brakeFactor = Math.max(0.08, Math.sqrt(frac))
        targetSpeed = Math.min(targetSpeed, Math.round(active.idealSpeedKmh * brakeFactor))
        isBraking = distanceToNextM < 58
      } else if (needsSlowTurn && distanceToNextM < 55) {
        const cornerSpeed = next.kind === 'turn-right' ? 16 : 20
        const rawT = Math.max(0, Math.min(1, distanceToNextM / 55))
        const smoothT = rawT * rawT * (3 - 2 * rawT)
        targetSpeed = Math.min(
          targetSpeed,
          Math.round(cornerSpeed + (active.idealSpeedKmh - cornerSpeed) * smoothT),
        )
        isBraking = distanceToNextM < 40 && targetSpeed < active.idealSpeedKmh - 5
      }

      // Ontario lead signal rule: activate blinker cleanly 40–55m before turn, lane change, or curb pull-over
      const leadDist =
        next.kind === 'parallel-park' ||
        next.kind === 'uphill-park' ||
        next.kind === 'three-point-turn'
          ? 42
          : 55
      if (next.signal !== 'none' && distanceToNextM <= leadDist) {
        signal = next.signal
      }
    }

    // Authentic Ontario post-maneuver & multi-lane change turn signal choreography!
    if (active.laneScene === 'arterial-lane-change' && distSinceActive <= 162) {
      // Sheppard Ave E S-curve: LEFT signal entering left lane (0..72m), cancel in left lane (72..88m), RIGHT signal returning right (88..162m)!
      if (distSinceActive <= 72) signal = 'left'
      else if (distSinceActive <= 88) signal = 'none'
      else signal = 'right'
    } else if (active.laneScene === 'parallel-park' && distSinceActive <= 22) {
      // Leaving parallel park: LEFT signal passing target sedan (0..9.5m), RIGHT signal returning to right lane (9.5..22m)!
      signal = distSinceActive <= 9.5 ? 'left' : 'right'
    } else if (active.laneScene === 'uphill-park' && distSinceActive <= 44) {
      // Leaving uphill park & bypassing parked neighbor: LEFT signal pulling out/passing (0..26m), RIGHT signal returning to lane (26..44m)!
      signal = distSinceActive <= 26 ? 'left' : 'right'
    } else if (
      signal === 'none' &&
      active.signal !== 'none' &&
      active.kind !== 'three-point-turn' &&
      distSinceActive <= 24
    ) {
      // Keep intersection turn signal active cleanly through the C2 corner apex, cancelling as wheels straighten
      signal = active.signal
    }
  }

  let dwellLabel: string | null = null
  if (state.isDwelling) {
    if (activeManeuver) {
      dwellLabel = activeManeuver.stepLabel
    } else {
      const secs = Math.max(1, Math.ceil(state.dwellRemainingSec))
      if (active.id.endsWith('tideswell-right')) {
        dwellLabel = `All-Way Stop · Full 3s Hold (${secs}s)`
      } else if (active.id.endsWith('kingston-right')) {
        dwellLabel =
          state.dwellRemainingSec <= 0.7
            ? 'Green Light · Check Blind Spot & Turn Right'
            : `Red Light · Hold Behind Line (${secs}s)`
      } else if (active.laneScene === 'left-turn-yield') {
        dwellLabel = `Yield Left · Wheels Straight (${secs}s)`
      } else {
        switch (active.kind) {
          case 'stop-sign':
            dwellLabel = `Full 3-Sec Stop Behind Line · ${secs}s`
            break
          case 'uphill-park':
            dwellLabel = `Uphill Park · Wheels LEFT + E-Brake (${secs}s)`
            break
          case 'arrive-park':
            dwellLabel = 'Final Plaza Park · Shift P + E-Brake'
            break
          default:
            dwellLabel = `Examiner Check · ${secs}s`
        }
      }
    }
  }

  return {
    distanceM: state.distanceM,
    totalDistanceM: index.totalLengthM,
    progress: Math.min(1, state.distanceM / index.totalLengthM),
    position,
    roadCenterPosition,
    bearing: finalBearing,
    wheelSteerDeg,
    lateralOffsetM,
    speedKmh: Math.max(0, Math.round(targetSpeed)),
    speedLimitKmh: active.speedLimitKmh,
    signal,
    isBraking,
    gear,
    activeCheckpoint: active,
    nextCheckpoint: next,
    distanceToNextM: Math.round(distanceToNextM),
    isDwelling: state.isDwelling,
    dwellRemainingSec: state.dwellRemainingSec,
    dwellLabel,
    activeManeuver,
    completedCoords,
    remainingCoords,
  }
}

export const SimulationEngineLive = Layer.succeed(SimulationEngine, {
  createInitialState: (route, answeredQuizzes = {}) =>
    Effect.succeed({
      distanceM: 0,
      isPlaying: false,
      speedMultiplier: 1,
      isDwelling: false,
      dwellRemainingSec: 0,
      dwellCompletedIds: new Set<string>(),
      activeQuizCheckpointId: null,
      answeredQuizzes: { ...answeredQuizzes },
      visitedCheckpoints: new Set<string>([route.checkpoints[0].id]),
      completed: false,
    }),

  step: (route, index, state, deltaSec, options) =>
    Effect.sync(() => {
      if (!state.isPlaying || state.completed || state.activeQuizCheckpointId !== null) {
        return state
      }

      const safeDt = Math.max(0, Math.min(0.25, deltaSec))

      // Handle active dwell countdown (scales cleanly with speedMultiplier so 4x feels crisp!)
      if (state.isDwelling) {
        const remaining = state.dwellRemainingSec - safeDt * state.speedMultiplier
        if (remaining > 0) {
          return { ...state, dwellRemainingSec: remaining }
        }
        const { active } = getCheckpointContext(route.checkpoints, state.distanceM)
        const nextDwellDone = new Set(state.dwellCompletedIds)
        nextDwellDone.add(active.id)
        // After a true 180° 3-point turn finishes, nudge distanceM just past the reversal vertex so
        // the car immediately continues along the opposite outbound leg with ZERO jump or snap!
        let nextDistanceM = state.distanceM
        if (active.kind === 'three-point-turn') {
          const rev = index.reversalDists.find((r) => Math.abs(r - state.distanceM) <= 3)
          if (rev !== undefined) {
            // Mirror state.distanceM across the reversal vertex (`2 * rev - state.distanceM`) so
            // the exit point matches the exact physical anchor on the outbound leg, then step +0.12m forward.
            nextDistanceM = Math.min(
              index.totalLengthM,
              Math.max(rev + 0.12, 2 * rev - state.distanceM + 0.12),
            )
          }
        }
        const isFinal = nextDistanceM >= index.totalLengthM - 2
        return {
          ...state,
          distanceM: nextDistanceM,
          isDwelling: false,
          dwellRemainingSec: 0,
          dwellCompletedIds: nextDwellDone,
          completed: isFinal,
          isPlaying: isFinal ? false : state.isPlaying,
        }
      }

      const frame = computeFrameSync(route, index, state)
      // Natural real-world creep speed floor (~5.5 km/h) so braking into stop bars feels smooth & unhurried
      const speedMs = Math.max(1.55, (frame.speedKmh * 1000) / 3600)
      const stepMeters = speedMs * safeDt * state.speedMultiplier
      let nextDist = Math.min(index.totalLengthM, state.distanceM + stepMeters)

      // Check Quiz-Me trigger (~28m before an unanswered quiz checkpoint)
      if (options.quizMode) {
        for (const cp of route.checkpoints) {
          if (!cp.quiz) continue
          if (state.answeredQuizzes[cp.id]) continue
          const triggerAt = Math.max(0, cp.distanceM - 28)
          if (state.distanceM < triggerAt && nextDist >= triggerAt) {
            return {
              ...state,
              distanceM: triggerAt,
              activeQuizCheckpointId: cp.id,
            }
          }
        }
      }

      // Check if we crossed a checkpoint that has a dwell (full stop / maneuver)
      let triggeredDwellCp: RouteCheckpoint | null = null
      for (const cp of route.checkpoints) {
        if (!cp.dwellSeconds || state.dwellCompletedIds.has(cp.id)) continue
        if (state.distanceM <= cp.distanceM && nextDist >= cp.distanceM) {
          triggeredDwellCp = cp
          nextDist = Math.min(index.totalLengthM, cp.distanceM)
          break
        }
      }

      const visited = new Set(state.visitedCheckpoints)
      for (const cp of route.checkpoints) {
        if (nextDist >= cp.distanceM - 2) visited.add(cp.id)
      }

      if (triggeredDwellCp?.dwellSeconds) {
        return {
          ...state,
          distanceM: nextDist,
          isDwelling: true,
          dwellRemainingSec: triggeredDwellCp.dwellSeconds,
          visitedCheckpoints: visited,
        }
      }

      if (nextDist >= index.totalLengthM - 0.5) {
        return {
          ...state,
          distanceM: index.totalLengthM,
          isPlaying: false,
          completed: true,
          visitedCheckpoints: visited,
        }
      }

      return {
        ...state,
        distanceM: nextDist,
        visitedCheckpoints: visited,
      }
    }),

  jumpToCheckpoint: (route, state, checkpointId) => {
    const target = route.checkpoints.find((c) => c.id === checkpointId)
    if (!target) {
      return Effect.fail(new RouteNotFoundError({ routeId: checkpointId }))
    }
    const doneBefore = new Set<string>()
    const visited = new Set<string>()
    for (const cp of route.checkpoints) {
      if (cp.distanceM < target.distanceM) {
        doneBefore.add(cp.id)
        visited.add(cp.id)
      }
    }
    visited.add(target.id)
    const isFinal = target.kind === 'arrive-park'
    return Effect.succeed({
      ...state,
      distanceM: target.distanceM,
      isPlaying: isFinal ? false : state.isPlaying,
      isDwelling: false,
      dwellRemainingSec: 0,
      dwellCompletedIds: doneBefore,
      activeQuizCheckpointId: null,
      visitedCheckpoints: visited,
      completed: isFinal,
    })
  },

  seekDistance: (route, index, state, distanceM) =>
    Effect.sync(() => {
      const clamped = Math.max(0, Math.min(index.totalLengthM, distanceM))
      const doneBefore = new Set<string>()
      const visited = new Set<string>()
      for (const cp of route.checkpoints) {
        // Keep a checkpoint runnable if scrubbed right onto it; only mark strictly earlier checkpoints as done
        if (cp.distanceM < clamped - 1.5) {
          doneBefore.add(cp.id)
          visited.add(cp.id)
        } else if (cp.distanceM <= clamped) {
          visited.add(cp.id)
        }
      }
      return {
        ...state,
        distanceM: clamped,
        isDwelling: false,
        dwellRemainingSec: 0,
        dwellCompletedIds: doneBefore,
        activeQuizCheckpointId: null,
        visitedCheckpoints: visited,
        completed: clamped >= index.totalLengthM - 0.5,
      }
    }),

  answerQuiz: (route, state, checkpointId, selectedIndex) => {
    const cp = route.checkpoints.find((c) => c.id === checkpointId)
    if (!cp?.quiz) {
      return Effect.fail(new RouteNotFoundError({ routeId: checkpointId }))
    }
    const correct = cp.quiz.correctIndex === selectedIndex
    return Effect.succeed({
      ...state,
      activeQuizCheckpointId: null,
      answeredQuizzes: {
        ...state.answeredQuizzes,
        [checkpointId]: { selectedIndex, correct },
      },
    })
  },

  computeFrame: (route, index, state) => Effect.sync(() => computeFrameSync(route, index, state)),
})

export function selectBannerCheckpoint(frame: SimFrame): RouteCheckpoint {
  if (frame.isDwelling) return frame.activeCheckpoint
  if (frame.nextCheckpoint && frame.distanceToNextM < 130) return frame.nextCheckpoint
  return frame.activeCheckpoint
}

export function computeReadinessScore(
  route: G2Route,
  answeredQuizzes: Readonly<Record<string, QuizAnswerRecord>>,
): {
  readonly totalQuizzes: number
  readonly answeredCount: number
  readonly correctCount: number
  readonly percent: number
} {
  const quizCheckpoints = route.checkpoints.filter((c) => c.quiz !== undefined)
  const totalQuizzes = quizCheckpoints.length
  let answeredCount = 0
  let correctCount = 0
  for (const cp of quizCheckpoints) {
    const rec = answeredQuizzes[cp.id]
    if (rec) {
      answeredCount++
      if (rec.correct) correctCount++
    }
  }
  const percent = answeredCount === 0 ? 100 : Math.round((correctCount / answeredCount) * 100)
  return { totalQuizzes, answeredCount, correctCount, percent }
}
