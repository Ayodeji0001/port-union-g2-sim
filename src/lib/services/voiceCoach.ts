import { Context, Effect, Layer } from 'effect'
import { SpeechUnavailableError } from '../domain/schema'

export interface VoiceCoachShape {
  readonly speak: (text: string) => Effect.Effect<void, SpeechUnavailableError>
  readonly cancel: () => Effect.Effect<void>
}

export class VoiceCoach extends Context.Tag('VoiceCoach')<VoiceCoach, VoiceCoachShape>() {}

export const VoiceCoachBrowserLive = Layer.succeed(VoiceCoach, {
  speak: (text) =>
    Effect.try({
      try: () => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          throw new Error('SpeechSynthesis not supported')
        }
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = 'en-CA'
        utterance.rate = 1.04
        utterance.pitch = 1.0
        window.speechSynthesis.speak(utterance)
      },
      catch: (err) => new SpeechUnavailableError({ reason: String(err) }),
    }),
  cancel: () =>
    Effect.sync(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }),
})

export const VoiceCoachSilent = Layer.succeed(VoiceCoach, {
  speak: () => Effect.void,
  cancel: () => Effect.void,
})
