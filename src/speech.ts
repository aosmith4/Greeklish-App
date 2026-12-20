// The only module that touches speech synthesis (L1 in docs/exercise-types-plan.md, "Listening").
//
// Rules this module enforces:
//  - Only Greek is spoken, and only with a Greek voice: with none, `voice` is undefined and the speaker buttons are hidden.
//  - Speech starts only from `speak`, which the UI calls from a tap (iOS speaks only in answer to one). Nothing plays on its own.
//  - A new `speak` stops what is playing first, so a tap while speaking starts the word again.
import { createContext, useContext, useSyncExternalStore } from 'react'

/** What the module needs of a voice. A browser's SpeechSynthesisVoice has all of it. */
export interface SpeechVoice {
  readonly name: string
  readonly lang: string
  /** True when the voice runs on the device, so it works offline. */
  readonly localService: boolean
  readonly default: boolean
}

/** The voice in use, as the UI sees it. */
export interface VoiceInfo {
  readonly name: string
  readonly lang: string
  /** False for a voice that needs a connection (such as Chrome's "Google Ελληνικά" on a computer). */
  readonly offline: boolean
}

export interface SpeechState {
  /** The Greek voice speech uses; undefined when the device has none. */
  readonly voice?: VoiceInfo
}

/** What the UI sees. Tests supply a fake driver to `createSpeech`, never the browser's speech synthesis. */
export interface Speech {
  /** Stable snapshot (a new object only when the voice changed), usable with useSyncExternalStore. */
  getState(): SpeechState
  subscribe(listener: () => void): () => void
  /** Speak Greek text with the Greek voice, stopping anything already playing. Does nothing without a Greek voice. */
  speak(text: string): void
  /** Stop speaking. */
  stop(): void
}

export interface SpeechDriver<V extends SpeechVoice = SpeechVoice> {
  /** The voices on the device now. The list can be empty at launch and arrive later. */
  voices(): readonly V[]
  /** Call `listener` when the list of voices changes. */
  onVoicesChanged(listener: () => void): void
  speak(text: string, voice: V): void
  cancel(): void
}

/** True for a Greek voice: "el", "el-GR", "el_GR", in any letter case. */
export const isGreekVoice = (voice: SpeechVoice) => /^el(?:[-_]|$)/i.test(voice.lang)

const ENHANCED = /enhanced|premium|βελτιωμέν/i

/**
 * The Greek voice to speak with, or undefined when there is none. A voice on the device comes first, since it works
 * offline; then an enhanced or premium one (iOS offers better Greek voices as downloads); then el-GR; then the
 * browser's default. Otherwise the order the device lists them in.
 */
export function pickGreekVoice<V extends SpeechVoice>(voices: readonly V[]): V | undefined {
  const score = (voice: V) => (voice.localService ? 8 : 0) + (ENHANCED.test(voice.name) ? 4 : 0) + (/^el[-_]gr$/i.test(voice.lang) ? 2 : 0) + (voice.default ? 1 : 0)
  return voices.filter(isGreekVoice).reduce<V | undefined>((best, voice) => (!best || score(voice) > score(best) ? voice : best), undefined)
}

export function createSpeech<V extends SpeechVoice>(driver: SpeechDriver<V>): Speech {
  const listeners = new Set<() => void>()
  let voice: V | undefined
  let state: SpeechState = {}

  // The list of voices can arrive after launch, so it is read again whenever the browser says it changed and
  // whenever a speaker button or Settings starts to watch it.
  const refresh = () => {
    let next: V | undefined
    try { next = pickGreekVoice(driver.voices()) } catch { next = undefined }
    voice = next
    const info = next && { name: next.name, lang: next.lang, offline: next.localService }
    const same = info?.name === state.voice?.name && info?.lang === state.voice?.lang && info?.offline === state.voice?.offline
    if (same) return
    state = info ? { voice: info } : {}
    listeners.forEach(listener => listener())
  }

  try { driver.onVoicesChanged(refresh) } catch { /* no speech synthesis: there is never a voice */ }
  refresh()

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      refresh()
      return () => { listeners.delete(listener) }
    },
    speak(text) {
      const words = text.trim()
      if (!voice || !words) return
      try {
        driver.cancel()
        driver.speak(words, voice)
      } catch { /* a browser that refuses to speak leaves the page as it was */ }
    },
    stop() {
      try { driver.cancel() } catch { /* nothing to stop */ }
    },
  }
}

// ---- Real implementation (the browser's speechSynthesis) ---------------------------------------------------------

/** The browser's speech synthesis, or a driver with no voices where there is none (jsdom, old browsers). */
export function createBrowserSpeechDriver(): SpeechDriver<SpeechSynthesisVoice> {
  const synth = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
    ? window.speechSynthesis
    : undefined
  if (!synth) return { voices: () => [], onVoicesChanged: () => undefined, speak: () => undefined, cancel: () => undefined }
  return {
    voices: () => synth.getVoices(),
    onVoicesChanged: listener => synth.addEventListener('voiceschanged', listener),
    speak(text, voice) {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.voice = voice
      utterance.lang = voice.lang
      // Chrome on Android can be left paused after the app was in the background; speaking then would stay silent.
      if (synth.paused) synth.resume()
      synth.speak(utterance)
    },
    cancel() {
      if (synth.speaking || synth.pending) synth.cancel()
    },
  }
}

let defaultSpeech: Speech | undefined
/** The real implementation, created on first use so importing this module has no side effects. */
export function getDefaultSpeech(): Speech {
  defaultSpeech ??= createSpeech(createBrowserSpeechDriver())
  return defaultSpeech
}

/** Speech for everything inside the App; the App provides the real or an injected one. */
export const SpeechContext = createContext<Speech | undefined>(undefined)

/** The speech the App provides, or the real one outside it (a component rendered on its own in a test). */
export function useSpeech(): Speech {
  return useContext(SpeechContext) ?? getDefaultSpeech()
}

/** The Greek voice in use, kept up to date; undefined when the device has none. */
export function useGreekVoice(): VoiceInfo | undefined {
  const speech = useSpeech()
  return useSyncExternalStore(speech.subscribe, speech.getState).voice
}
