import { Context, Effect, Layer, Schema } from 'effect'
import { type ProgressSnapshot, ProgressSnapshotSchema, StorageError } from '../domain/schema'

const STORAGE_KEY = 'port-union-g2-sim:progress:v1'

export const EMPTY_PROGRESS: ProgressSnapshot = {
  answeredQuizzes: {},
  visitedCheckpoints: [],
}

export interface ProgressStoreShape {
  readonly load: () => Effect.Effect<ProgressSnapshot, StorageError>
  readonly save: (snapshot: ProgressSnapshot) => Effect.Effect<void, StorageError>
  readonly reset: () => Effect.Effect<void, StorageError>
}

export class ProgressStore extends Context.Tag('ProgressStore')<
  ProgressStore,
  ProgressStoreShape
>() {}

export const ProgressStoreBrowserLive = Layer.succeed(ProgressStore, {
  load: () =>
    Effect.try({
      try: () => {
        if (typeof window === 'undefined' || !window.localStorage) {
          return EMPTY_PROGRESS
        }
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return EMPTY_PROGRESS
        const parsed = JSON.parse(raw)
        return Schema.decodeUnknownSync(ProgressSnapshotSchema)(parsed)
      },
      catch: (cause) => new StorageError({ operation: 'load', cause }),
    }),
  save: (snapshot) =>
    Effect.try({
      try: () => {
        if (typeof window === 'undefined' || !window.localStorage) return
        const encoded = Schema.encodeSync(ProgressSnapshotSchema)(snapshot)
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(encoded))
      },
      catch: (cause) => new StorageError({ operation: 'save', cause }),
    }),
  reset: () =>
    Effect.try({
      try: () => {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.removeItem(STORAGE_KEY)
      },
      catch: (cause) => new StorageError({ operation: 'reset', cause }),
    }),
})

export function makeProgressStoreMemoryLive(): Layer.Layer<ProgressStore> {
  let memory: ProgressSnapshot = EMPTY_PROGRESS
  return Layer.succeed(ProgressStore, {
    load: () => Effect.succeed(memory),
    save: (snapshot) =>
      Effect.sync(() => {
        memory = snapshot
      }),
    reset: () =>
      Effect.sync(() => {
        memory = EMPTY_PROGRESS
      }),
  })
}
