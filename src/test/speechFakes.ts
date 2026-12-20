import { createSpeech, type Speech, type SpeechDriver, type SpeechVoice } from '../speech'

export const voice = (name: string, lang: string, localService = true, isDefault = false): SpeechVoice => ({ name, lang, localService, default: isDefault })
export const MELINA = voice('Melina', 'el-GR')

export interface FakeSpeech {
  readonly speech: Speech
  /** Everything spoken, in order, with the voice it was spoken in. */
  readonly spoken: { text: string; voice: SpeechVoice }[]
  /** How many times speech was cancelled (by `stop`, and by `speak` before it speaks). */
  readonly cancels: () => number
  /** Replace the device's voices and report the change, as a browser's voiceschanged does. */
  setVoices(voices: readonly SpeechVoice[]): void
}

/** The real speech module over a fake driver: no speech synthesis, which jsdom does not have. */
export function createFakeSpeech(voices: readonly SpeechVoice[] = [MELINA]): FakeSpeech {
  let list = voices
  let changed: (() => void) | undefined
  let cancelled = 0
  const spoken: { text: string; voice: SpeechVoice }[] = []
  const driver: SpeechDriver = {
    voices: () => list,
    onVoicesChanged: listener => { changed = listener },
    speak: (text, chosen) => { spoken.push({ text, voice: chosen }) },
    cancel: () => { cancelled += 1 },
  }
  return { speech: createSpeech(driver), spoken, cancels: () => cancelled, setVoices(next) { list = next; changed?.() } }
}
