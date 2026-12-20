import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { type StorageLike } from './localState'
import { chooseOption, openWords, radioFor, toggleChapter } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'
import type { VocabularySources } from './vocabulary'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const file = (name: string) => readFileSync(resolve(process.cwd(), 'public/vocab', name), 'utf8')
const published = (): VocabularySources => ({ 'chapters.csv': file('chapters.csv'), 'words.csv': file('words.csv'), 'forms.csv': file('forms.csv') })

/** Chapter 1's nouns, from the vocabulary files: every reading of each spelling as [case, number]. */
const CHAPTER_1_NOUNS = (() => {
  const words = new Set(file('words.csv').trim().split('\n').slice(1).map(line => line.split(',')).filter(cols => cols[4] === 'noun' && cols[7] === '1').map(cols => cols[0]))
  const readings = new Map<string, [string, string][]>()
  let prompts = 0
  const seen = new Set<string>()
  const dictionary = new Set<string>()
  for (const [wordId, greek, , grammaticalCase, number] of file('forms.csv').trim().split('\n').slice(1).map(line => line.split(','))) {
    if (!words.has(wordId)) continue
    readings.set(greek, [...readings.get(greek) ?? [], [grammaticalCase, number]])
    // Common forms (no vocative) other than the dictionary form, one prompt per spelling of a word.
    if (!dictionary.has(wordId)) { dictionary.add(wordId); continue }
    if (grammaticalCase === 'voc' || seen.has(`${wordId}|${greek}`)) continue
    seen.add(`${wordId}|${greek}`)
    prompts += 1
  }
  return { readings, prompts }
})()

async function mount(storage: StorageLike = new MemoryStorage()) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher: vocabFetcher(published()) }} />) })
  await settle()
  return { container, root, storage }
}
const buttons = (container: HTMLElement) => Array.from(container.querySelectorAll('button'))
const click = async (container: HTMLElement, text: string) => {
  const b = buttons(container).find(item => item.textContent === text)
  if (!b) throw new Error(`no button ${text}`)
  await act(async () => { b.click() })
}
const chip = (container: HTMLElement, group: string, text: string) => Array.from(container.querySelectorAll(`[role="group"][aria-label="${group}"] .chip`)).find(c => c.firstChild?.textContent === text) as HTMLButtonElement
const legends = (container: HTMLElement) => Array.from(container.querySelectorAll('legend')).map(legend => legend.textContent)
const summary = (container: HTMLElement) => container.querySelector('.start-summary')!.textContent
const verdict = (container: HTMLElement) => container.querySelector('.feedback-verdict')!.textContent
const shown = (container: HTMLElement) => container.querySelector('.prompt-text')!.textContent!
const CASES: Record<string, string> = { nom: 'nominative', acc: 'accusative', gen: 'genitive', voc: 'vocative' }
const NUMBERS: Record<string, string> = { sg: 'Singular', pl: 'Plural' }
/** Taps a value in a grammar row by its spoken name or its text. */
const pick = async (container: HTMLElement, row: string, name: string) => {
  const b = Array.from(container.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${row}"] button`)).find(item => (item.getAttribute('aria-label') ?? item.textContent) === name)
  if (!b) throw new Error(`no ${name} in ${row}`)
  await act(async () => { b.click() })
}
const answer = async (container: HTMLElement, [grammaticalCase, number]: readonly string[]) => {
  await pick(container, 'Case', CASES[grammaticalCase])
  // Nouns with no singular or no plural have no Number row.
  if (container.querySelector('[role="group"][aria-label="Number"]')) await pick(container, 'Number', NUMBERS[number])
}
const start = async (container: HTMLElement) => {
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'name')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  await chooseOption(container, 'Forms', 'common')
  await click(container, 'Start')
}

test('Name the form hides Answer by and Direction, and turns Dictionary off', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'name')
  expect(legends(container)).not.toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(radioFor(container, 'Forms', 'dictionary').disabled).toBe(true)
  expect(radioFor(container, 'Forms', 'common').checked).toBe(true)
  expect(container.textContent).toContain('Dictionary is off: Name the form leaves out the dictionary form')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  expect(summary(container)).toContain(`${CHAPTER_1_NOUNS.prompts} prompts`)
})

test('picking case and number: every reading of the spelling counts, and the review resumes', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await start(first.container)
  expect(first.container.querySelector('.eyebrow')!.textContent).toBe('Name the form')
  // "from …" names the dictionary form, unless the form is spelled like it (γυναίκα, acc. sg.).
  expect(first.container.querySelector('.name-source')?.textContent ?? 'from').toMatch(/^from/)
  const check = () => buttons(first.container).find(b => b.textContent === 'Check')!
  expect(check().disabled).toBe(true)

  const readings = CHAPTER_1_NOUNS.readings.get(shown(first.container))!
  // The last reading of the spelling, which is not always the form that was drawn.
  await answer(first.container, readings.at(-1)!)
  expect(check().disabled).toBe(false)
  // Check waits in the action bar; picks are marked as pressed until it is tapped.
  expect(check().closest('.action-bar')).not.toBeNull()
  expect(first.container.querySelectorAll('.answer-button[aria-pressed="true"]')).toHaveLength(readings.at(-1)!.length)
  await click(first.container, 'Check')
  expect(verdict(first.container)).toBe('Correct!')
  expect(first.container.querySelector('.action-bar')!.textContent).toBe('Next')
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ nmg: [1, 1] }])

  await click(first.container, 'Next')
  const second = CHAPTER_1_NOUNS.readings.get(shown(first.container))!
  const wrongCase = Object.keys(CASES).find(c => !second.some(([grammaticalCase]) => grammaticalCase === c))!
  await answer(first.container, [wrongCase, second[0][1]])
  await click(first.container, 'Check')
  expect(verdict(first.container)).toBe('Not quite.')
  expect(first.container.querySelector('.feedback-expected')!.textContent).toMatch(/Expected answer: (nom|acc|gen|voc)\./)
  expect(first.container.querySelector('.answer-button.incorrect')!.getAttribute('aria-label')).toBe(CASES[wrongCase])
  const onScreen = shown(first.container)
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const again = await mount(storage)
  expect(shown(again.container)).toBe(onScreen)
  expect(verdict(again.container)).toBe('Not quite.')
  expect(again.container.querySelector('.answer-button.incorrect')!.getAttribute('aria-label')).toBe(CASES[wrongCase])
  await click(again.container, 'Pause')
  expect(again.container.querySelector('.resume-strip')!.textContent).toContain(`Name the form in chapter 1, 2 of ${Math.min(20, CHAPTER_1_NOUNS.prompts)} answered`)
})
