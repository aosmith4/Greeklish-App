import { expect, test, vi } from 'vitest'
import { createBrowserSpeechDriver, createSpeech, isGreekVoice, pickGreekVoice } from './speech'
import { createFakeSpeech, MELINA, voice } from './test/speechFakes'

test('only Greek voices count, whatever the letter case or separator', () => {
  expect(['el', 'el-GR', 'EL_gr', 'el-CY'].map(lang => isGreekVoice(voice('x', lang)))).toEqual([true, true, true, true])
  expect(['en-GB', 'ell', 'de-DE', ''].map(lang => isGreekVoice(voice('x', lang)))).toEqual([false, false, false, false])
})

test('picks a voice on the device before one that needs a connection, then an enhanced one, then el-GR', () => {
  const online = voice('Google Ελληνικά', 'el-GR', false, true)
  const plain = voice('Melina', 'el-GR')
  const enhanced = voice('Melina (Enhanced)', 'el-GR')
  const cyprus = voice('Cyprus', 'el-CY')
  expect(pickGreekVoice([voice('Daniel', 'en-GB', true, true), online, plain])).toBe(plain)
  expect(pickGreekVoice([plain, enhanced])).toBe(enhanced)
  expect(pickGreekVoice([cyprus, plain])).toBe(plain)
  expect(pickGreekVoice([online])).toBe(online)
  expect(pickGreekVoice([voice('Daniel', 'en-GB')])).toBeUndefined()
  expect(pickGreekVoice([])).toBeUndefined()
})

test('reports the voice in use, and whether it works offline', () => {
  expect(createFakeSpeech().speech.getState()).toEqual({ voice: { name: 'Melina', lang: 'el-GR', offline: true } })
  expect(createFakeSpeech([voice('Google Ελληνικά', 'el-GR', false)]).speech.getState().voice?.offline).toBe(false)
  expect(createFakeSpeech([voice('Daniel', 'en-GB')]).speech.getState()).toEqual({})
})

test('voices that arrive after launch are picked up, and the snapshot changes only when the voice does', () => {
  const fake = createFakeSpeech([])
  const listener = vi.fn()
  fake.speech.subscribe(listener)
  expect(fake.speech.getState().voice).toBeUndefined()
  fake.setVoices([MELINA])
  expect(fake.speech.getState().voice?.name).toBe('Melina')
  expect(listener).toHaveBeenCalledTimes(1)
  const snapshot = fake.speech.getState()
  fake.setVoices([MELINA, voice('Daniel', 'en-GB')])
  expect(fake.speech.getState()).toBe(snapshot)
  expect(listener).toHaveBeenCalledTimes(1)
})

test('speaks with the Greek voice, stopping what is playing first', () => {
  const daniel = voice('Daniel', 'en-GB', true, true)
  const fake = createFakeSpeech([daniel, MELINA])
  fake.speech.speak('  ο φίλος ')
  expect(fake.spoken).toEqual([{ text: 'ο φίλος', voice: MELINA }])
  expect(fake.cancels()).toBe(1)
  fake.speech.speak('ο φίλος')
  expect(fake.spoken).toHaveLength(2)
  expect(fake.cancels()).toBe(2)
  fake.speech.stop()
  expect(fake.cancels()).toBe(3)
})

test('says nothing without a Greek voice, or with nothing to say', () => {
  const fake = createFakeSpeech([voice('Daniel', 'en-GB')])
  fake.speech.speak('ο φίλος')
  expect(fake.spoken).toEqual([])
  const greek = createFakeSpeech()
  greek.speech.speak('   ')
  expect(greek.spoken).toEqual([])
})

test('a driver that throws leaves the app as it was', () => {
  const speech = createSpeech({
    voices: () => { throw new Error('no voices') },
    onVoicesChanged: () => { throw new Error('no events') },
    speak: () => { throw new Error('no speech') },
    cancel: () => { throw new Error('no cancel') },
  })
  expect(speech.getState()).toEqual({})
  expect(() => { speech.speak('ο φίλος'); speech.stop() }).not.toThrow()
})

test('without speech synthesis (jsdom) the browser driver has no voices', () => {
  const driver = createBrowserSpeechDriver()
  expect(driver.voices()).toEqual([])
  expect(createSpeech(driver).getState()).toEqual({})
})

test('the browser driver speaks an utterance in the voice and its language', () => {
  const synth = { getVoices: vi.fn(() => [MELINA]), addEventListener: vi.fn(), speak: vi.fn(), cancel: vi.fn(), resume: vi.fn(), speaking: true, pending: false, paused: true }
  class Utterance { voice: unknown; lang = ''; constructor(readonly text: string) {} }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  try {
    const driver = createBrowserSpeechDriver()
    expect(driver.voices()).toEqual([MELINA])
    driver.cancel()
    driver.speak('καλημέρα', MELINA as unknown as SpeechSynthesisVoice)
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    expect(synth.resume).toHaveBeenCalledTimes(1)
    expect(synth.speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'καλημέρα', voice: MELINA, lang: 'el-GR' }))
    synth.speaking = false
    driver.cancel()
    expect(synth.cancel).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
