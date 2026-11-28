import { Data, Schema } from 'effect'

export const TurnSignalSchema = Schema.Literal('none', 'left', 'right', 'hazard')
export type TurnSignal = typeof TurnSignalSchema.Type

export const ManeuverKindSchema = Schema.Literal(
  'depart',
  'straight',
  'turn-right',
  'turn-left',
  'slight-right',
  'slight-left',
  'lane-change',
  'stop-sign',
  'parallel-park',
  'uphill-park',
  'three-point-turn',
  'arrive-park',
)
export type ManeuverKind = typeof ManeuverKindSchema.Type

export const LaneSceneKindSchema = Schema.Literal(
  'plaza-exit',
  'stop-left-turn',
  'stop-right-turn',
  'residential-40',
  'parallel-park',
  'uphill-park',
  'three-point-turn',
  'arterial-right-lane',
  'arterial-lane-change',
  'left-turn-yield',
  'plaza-park',
)
export type LaneSceneKind = typeof LaneSceneKindSchema.Type

export const CameraModeSchema = Schema.Literal('3d-nav', '2d-follow', 'overview')
export type CameraMode = typeof CameraModeSchema.Type

export const MapThemeSchema = Schema.Literal('day', 'satellite', 'night')
export type MapTheme = typeof MapThemeSchema.Type

export const CockpitLayoutSchema = Schema.Literal('split', 'fsd', 'map')
export type CockpitLayout = typeof CockpitLayoutSchema.Type

export const ManeuverGuideIdSchema = Schema.Literal(
  'parallel-park',
  'uphill-park',
  'three-point-turn',
  'reverse-park',
)
export type ManeuverGuideId = typeof ManeuverGuideIdSchema.Type

export const GearSchema = Schema.Literal('D', 'R', 'P', 'N')
export type Gear = typeof GearSchema.Type

export const CoordTupleSchema = Schema.Tuple(Schema.Number, Schema.Number)
export type CoordTuple = readonly [number, number]

export const QuizPromptSchema = Schema.Struct({
  question: Schema.String.pipe(Schema.minLength(5)),
  options: Schema.Tuple(Schema.String, Schema.String, Schema.String),
  correctIndex: Schema.Literal(0, 1, 2),
  examinerFeedback: Schema.String.pipe(Schema.minLength(5)),
})
export type QuizPrompt = typeof QuizPromptSchema.Type

export const RouteCheckpointSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.minLength(2)),
  distanceM: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
  instruction: Schema.String.pipe(Schema.minLength(2)),
  street: Schema.String.pipe(Schema.minLength(2)),
  laneGuidance: Schema.String,
  laneScene: LaneSceneKindSchema,
  laneRuleSummary: Schema.String,
  laneMistakeNote: Schema.String,
  kind: ManeuverKindSchema,
  speedLimitKmh: Schema.Number.pipe(Schema.greaterThan(0)),
  idealSpeedKmh: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)),
  signal: TurnSignalSchema,
  dwellSeconds: Schema.optional(Schema.Number.pipe(Schema.greaterThan(0))),
  dwellGear: Schema.optional(GearSchema),
  examinerChecks: Schema.Array(Schema.String).pipe(Schema.minItems(1)),
  trapWarning: Schema.optional(Schema.String),
  voiceCue: Schema.String,
  maneuverGuideId: Schema.optional(ManeuverGuideIdSchema),
  quiz: Schema.optional(QuizPromptSchema),
})
export type RouteCheckpoint = typeof RouteCheckpointSchema.Type

export const G2RouteSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.minLength(2)),
  name: Schema.String,
  badge: Schema.String,
  tagline: Schema.String,
  durationLabel: Schema.String,
  difficulty: Schema.Literal('Most Common', 'Common Alternate'),
  coordinates: Schema.Array(CoordTupleSchema).pipe(Schema.minItems(2)),
  checkpoints: Schema.Array(RouteCheckpointSchema).pipe(Schema.minItems(2)),
})
export type G2Route = typeof G2RouteSchema.Type

export const QuizAnswerRecordSchema = Schema.Struct({
  selectedIndex: Schema.Literal(0, 1, 2),
  correct: Schema.Boolean,
})
export type QuizAnswerRecord = typeof QuizAnswerRecordSchema.Type

export const ProgressSnapshotSchema = Schema.Struct({
  answeredQuizzes: Schema.Record({ key: Schema.String, value: QuizAnswerRecordSchema }),
  visitedCheckpoints: Schema.Array(Schema.String),
})
export type ProgressSnapshot = typeof ProgressSnapshotSchema.Type

export class RouteValidationError extends Data.TaggedError('RouteValidationError')<{
  readonly message: string
  readonly cause?: unknown
}> {}

export class RouteNotFoundError extends Data.TaggedError('RouteNotFoundError')<{
  readonly routeId: string
}> {}

export class SpeechUnavailableError extends Data.TaggedError('SpeechUnavailableError')<{
  readonly reason: string
}> {}

export class StorageError extends Data.TaggedError('StorageError')<{
  readonly operation: 'load' | 'save' | 'reset'
  readonly cause?: unknown
}> {}
