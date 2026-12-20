import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle } from './test/database'
import { type StorageLike } from './localState'
import { createFakeSpeech, voice, type FakeSpeech } from './test/speechFakes'
import { chooseOption, toggleChapter } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const file = (name: string) => readFileSync(resolve(process.cwd(), 'public/vocab', name), 'utf8')
const published = () => ({ 'chapters.csv': file('chapters.csv'), 'words.csv': file('words.csv'), 'forms.csv': file('forms.csv') })

async function mount(fake: FakeSpeech = createFakeSpeech()) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={new MemoryStorage()} speech={fake.speech} loadOptions={{ fetcher: vocabFetcher(published()) }} />) })
  await settle()
  return { container, fake }
}
const buttons = (container: HTMLElement) => Array.from(container.querySelectorAll('button'))
const click = async (container: HTMLElement, text: string) => {
  const b = buttons(container).find(item => item.textContent === text)
  if (!b) throw new Error(`no button ${text}`)
  await act(async () => { b.click() })
}
const press = async (button: Element | null | undefined) => {
  if (!button) throw new Error('no button')
  await act(async () => { (button as HTMLButtonElement).click() })
}
const promptSpeaker = (container: HTMLElement) => container.querySelector('.prompt-line .speaker-button')
const answerSpeaker = (container: HTMLElement) => container.querySelector('.feedback .speaker-button')
const heading = (container: HTMLElement) => container.querySelector('.prompt-text')!.textContent!
const lastSpoken = (fake: FakeSpeech) => fake.spoken.at(-1)?.text
/** Answers whatever is on screen, right or wrong: the first choice, or the first button of every row, then Check. */
const answerAnything = async (container: HTMLElement) => {
  const choice = container.querySelector('.choices .choice')
  if (choice) return press(choice)
  const rows = Array.from(container.querySelectorAll('.answer-row'))
  if (!rows.length) return press(container.querySelector('.answer-button'))
  for (const row of rows) await press(row.querySelector('button'))
  if (buttons(container).some(b => b.textContent === 'Check')) await click(container, 'Check')
}
async function start(container: HTMLElement, activity: string, options: Record<string, string> = {}, chapter = 'Welcome') {
  await toggleChapter(container, chapter)
  await chooseOption(container, 'Practise', activity)
  for (const [legend, value] of Object.entries(options)) await chooseOption(container, legend, value)
  await click(container, 'Start')
}

test('Meaning, Greek to English: the Greek prompt can be heard, as shown', async () => {
  const { container, fake } = await mount()
  await start(container, 'recall', { 'Answer by': 'multiple-choice', Direction: 'greek-to-english' })
  const button = promptSpeaker(container)
  expect(button?.getAttribute('aria-label')).toBe('Listen')
  await press(button)
  expect(lastSpoken(fake)).toBe(heading(container))
  expect(fake.spoken[0].voice.name).toBe('Melina')
  await answerAnything(container)
  // The feedback's Greek is the prompt again for a noun, so the prompt's speaker serves both.
  expect(promptSpeaker(container)).not.toBeNull()
})

test('Meaning, English to Greek: no speaker for the English prompt, one for the Greek answer', async () => {
  const { container, fake } = await mount()
  await start(container, 'recall', { 'Answer by': 'multiple-choice', Direction: 'english-to-greek' })
  expect(container.querySelector('.speaker-button')).toBeNull()
  await answerAnything(container)
  const button = answerSpeaker(container)
  expect(button?.getAttribute('aria-label')).toBe('Listen to the answer')
  await press(button)
  const spoken = lastSpoken(fake)!
  expect(spoken).toMatch(/\p{Script=Greek}/u)
  expect(container.querySelector('.feedback-form')!.textContent).toContain(spoken)
})

test('Articles & pronouns: the form can be heard, then the answer with its article', async () => {
  const { container, fake } = await mount()
  await start(container, 'articles')
  const form = heading(container)
  await press(promptSpeaker(container))
  expect(lastSpoken(fake)).toBe(form)
  await answerAnything(container)
  await press(answerSpeaker(container))
  expect(lastSpoken(fake)).toMatch(new RegExp(`^\\S+ ${form}$`, 'u'))
})

test('Form building: the dictionary form can be heard, then the form that was asked for', async () => {
  const { container, fake } = await mount()
  await start(container, 'forms', { Forms: 'common', 'Answer by': 'multiple-choice' })
  await press(promptSpeaker(container))
  expect(lastSpoken(fake)).toBe(heading(container))
  await answerAnything(container)
  await press(answerSpeaker(container))
  expect(container.querySelector('.feedback-form')!.textContent).toContain(lastSpoken(fake))
})

test('Name the form: one speaker, for the form on screen, before and after the answer', async () => {
  const { container, fake } = await mount()
  await start(container, 'name')
  const form = heading(container)
  await answerAnything(container)
  expect(answerSpeaker(container)).toBeNull()
  await press(promptSpeaker(container))
  expect(lastSpoken(fake)).toBe(form)
})

test('Spelling: the whole word is heard, with the gap filled', async () => {
  const { container, fake } = await mount()
  await start(container, 'spelling')
  await press(promptSpeaker(container))
  const spoken = lastSpoken(fake)!
  expect(heading(container)).not.toBe(spoken)
  await answerAnything(container)
  expect(container.querySelector('.feedback-form span[lang="el"]')!.textContent).toBe(spoken)
})

test('Accent: no speaker before the answer, since it would give the stress away', async () => {
  const { container, fake } = await mount()
  await start(container, 'accent')
  expect(container.querySelector('.speaker-button')).toBeNull()
  await answerAnything(container)
  await press(promptSpeaker(container))
  expect(lastSpoken(fake)).toMatch(/[άέήίόύώΐΰ]/u)
})

test('Agreement: the adjective and noun are heard as two items, then the phrase', async () => {
  const { container, fake } = await mount()
  await start(container, 'agreement', { Forms: 'common', 'Answer by': 'multiple-choice' }, 'Greengrocer')
  await press(promptSpeaker(container))
  expect(lastSpoken(fake)).toBe(heading(container).replace(' + ', ', '))
  await answerAnything(container)
  await press(answerSpeaker(container))
  expect(lastSpoken(fake)).toMatch(/^(ο|η|το|οι|τα|τον|την|τους|τις|του|της|των) \S+ \S+/u)
})

test('speech stops on Next and on Pause', async () => {
  const { container, fake } = await mount()
  await start(container, 'articles')
  await press(promptSpeaker(container))
  const afterSpeaking = fake.cancels()
  await answerAnything(container)
  await click(container, 'Next')
  expect(fake.cancels()).toBe(afterSpeaking + 1)
  await click(container, 'Pause')
  expect(fake.cancels()).toBe(afterSpeaking + 2)
})

test('without a Greek voice there are no speakers, and Settings says how to add one', async () => {
  const fake = createFakeSpeech([voice('Daniel', 'en-GB')])
  const { container } = await mount(fake)
  await start(container, 'recall', { 'Answer by': 'multiple-choice', Direction: 'greek-to-english' })
  expect(container.querySelector('.speaker-button')).toBeNull()
  await answerAnything(container)
  expect(container.querySelector('.speaker-button')).toBeNull()
  await click(container, 'Pause')
  await click(container, 'Settings')
  expect(container.querySelector('.greek-voice')!.textContent).toBe('No Greek voice was found on this device, so the speaker buttons are hidden and Listening is off.')
  // A voice installed while the app is open is picked up.
  await act(async () => { fake.setVoices([voice('Melina', 'el-GR')]) })
  expect(container.querySelector('.greek-voice')!.textContent).toBe('The speaker buttons and Listening read Greek with Melina (el-GR).')
})

test('Settings says when the Greek voice needs a connection', async () => {
  const { container } = await mount(createFakeSpeech([voice('Google Ελληνικά', 'el-GR', false)]))
  await click(container, 'Settings')
  expect(container.querySelector('.greek-voice')!.textContent).toBe('The speaker buttons and Listening read Greek with Google Ελληνικά (el-GR), which needs an internet connection.')
})
