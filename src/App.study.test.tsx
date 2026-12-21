import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { settle, testDatabase } from './test/database'
import { loadSettings, type StorageLike } from './localState'
import { chapterTile, chooseOption, openWords, radioFor, toggleChapter } from './test/ui'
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
/** The published vocabulary with the tag "at-home" on σκύλος and γάτα. */
const tagged = (): VocabularySources => {
  const sources = published()
  return { ...sources, 'words.csv': sources['words.csv'].replace(/^skylos,σκύλος,dog,,noun,m,,1,.*$/m, 'skylos,σκύλος,dog,,noun,m,,1,at-home').replace(/^gata,γάτα,cat,,noun,f,,1,.*$/m, 'gata,γάτα,cat,,noun,f,,1,at-home') }
}

/** The published vocabulary without its tags, to test how the Study screen looks when no word has tags. */
const untagged = (): VocabularySources => {
  const sources = published()
  const [header, ...rows] = sources['words.csv'].split('\n')
  return { ...sources, 'words.csv': [header, ...rows.map((row) => row.replace(/,[a-z0-9;-]+$/, ','))].join('\n') }
}

async function mount(storage: StorageLike = new MemoryStorage(), sources: VocabularySources = published()) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher: vocabFetcher(sources) }} />) })
  await settle()
  return { container, root, storage }
}
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(b => b.textContent === text)
const click = async (container: HTMLElement, text: string) => { const b = button(container, text); if (!b) throw new Error(`no button ${text}`); await act(async () => { b.click() }) }
const summary = (container: HTMLElement) => container.querySelector('.start-summary')!.textContent
const chip = (container: HTMLElement, group: string, text: string) => Array.from(container.querySelectorAll(`[role="group"][aria-label="${group}"] .chip`)).find(c => c.firstChild?.textContent === text) as HTMLButtonElement
const prompts = (container: HTMLElement) => Number(/(\d+) prompts?/.exec(summary(container) ?? '')![1])

test('chapter tiles show word counts, and choosing chapters updates the summary', async () => {
  const { container, storage } = await mount()
  expect(chapterTile(container, 'Welcome').getAttribute('aria-label')).toBe('Chapter 1, Welcome, 19 words')
  expect(chapterTile(container, 'Numbers').textContent).toBe('Numbers71 words')
  expect(summary(container)).toContain('Meaning in all chapters')
  // Every word has exactly one dictionary form, so the default selection has one prompt per word in words.csv.
  const wordCount = file('words.csv').trim().split('\n').length - 1
  // A review is the session length (20 by default) out of every prompt the choices allow.
  expect(summary(container)).toContain(`All words, dictionary form, choices in mixed directions, 20 of ${wordCount} prompts`)
  await toggleChapter(container, 'Welcome')
  await toggleChapter(container, 'Numbers')
  expect(summary(container)).toContain('Meaning in chapter 1 and Numbers')
  expect(container.querySelector('.picked')!.textContent).toBe('Welcome · Numbers')
  expect(loadSettings(storage).selectedChapters).toEqual(['1', 'numbers'])
  await click(container, 'Clear')
  expect(summary(container)).toContain('Meaning in all chapters')
})

test('the Start bar names the activity and how it is answered', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Answer by', 'loose-answer')
  await chooseOption(container, 'Direction', 'english-to-greek')
  expect(summary(container)).toMatch(/^Meaning in chapter 1All words, dictionary form, typing to Greek, \d+ prompts$/)
  await chooseOption(container, 'Forms', 'common')
  await chooseOption(container, 'Practise', 'forms')
  expect(summary(container)).toMatch(/^Form building in chapter 1All words, common forms, typing, 20 of \d+ prompts$/)
  // Accent is always answered by tapping, so the summary names no answer mode.
  await chooseOption(container, 'Practise', 'accent')
  expect(summary(container)).toMatch(/^Accent in chapter 1All words, common forms, 20 of \d+ prompts$/)
  // With no limit the review goes on through every prompt.
  await chooseOption(container, 'Session length', '0')
  expect(summary(container)).toMatch(/^Accent in chapter 1All words, common forms, \d+ prompts$/)
})

test('Practise comes first, and each activity keeps its own Forms and Answer by', async () => {
  const { container, storage } = await mount()
  const headings = () => Array.from(container.querySelectorAll('.study h2')).map(h => h.textContent)
  const options = () => Array.from(container.querySelectorAll('.option-row .disclosure-label')).map(label => label.textContent)
  expect(headings()).toEqual(['Practise', 'Chapters', 'Options'])
  expect(options()).toEqual(['Forms', 'How to answer', 'Session length'])
  await chooseOption(container, 'Answer by', 'loose-answer')

  await chooseOption(container, 'Practise', 'forms')
  expect(radioFor(container, 'Forms', 'common').checked).toBe(true)
  expect(radioFor(container, 'Answer by', 'loose-answer').checked).toBe(true)
  await chooseOption(container, 'Forms', 'all')
  await chooseOption(container, 'Answer by', 'strict-answer')

  // Accent is answered by tapping, so How to answer goes, and its Forms preset is its own.
  await chooseOption(container, 'Practise', 'accent')
  expect(options()).toEqual(['Forms', 'Session length'])
  await chooseOption(container, 'Forms', 'dictionary')

  await chooseOption(container, 'Practise', 'recall')
  expect(radioFor(container, 'Forms', 'dictionary').checked).toBe(true)
  expect(radioFor(container, 'Answer by', 'loose-answer').checked).toBe(true)
  await chooseOption(container, 'Practise', 'forms')
  expect(radioFor(container, 'Forms', 'all').checked).toBe(true)
  expect(radioFor(container, 'Answer by', 'strict-answer').checked).toBe(true)
  expect(loadSettings(storage).practiceByActivity).toEqual({
    recall: { formsPreset: 'dictionary', challengeLevel: 'loose-answer' },
    accent: { formsPreset: 'dictionary' },
    forms: { formsPreset: 'all', challengeLevel: 'strict-answer' },
  })
})

test('Options fold Forms, How to answer and Session length into rows that say what is chosen', async () => {
  const { container } = await mount()
  const row = (label: string) => Array.from(container.querySelectorAll<HTMLButtonElement>('.option-row')).find(item => item.querySelector('.disclosure-label')!.textContent === label)!
  const value = (label: string) => row(label).querySelector('.disclosure-value')!.textContent
  const panel = (label: string) => document.getElementById(row(label).getAttribute('aria-controls')!)!

  // Closed at first: each row names what is chosen, and its controls are in the page but hidden.
  expect(['Forms', 'How to answer', 'Session length'].map(value)).toEqual(['Dictionary form', 'Choices · Mixed', '20 prompts'])
  for (const label of ['Forms', 'How to answer', 'Session length']) {
    expect(row(label).getAttribute('aria-expanded')).toBe('false')
    expect(panel(label).hidden).toBe(true)
  }

  // A tap opens one row alone; its value follows what is chosen inside.
  await act(async () => { row('How to answer').click() })
  expect(row('How to answer').getAttribute('aria-expanded')).toBe('true')
  expect(panel('How to answer').hidden).toBe(false)
  expect(panel('Forms').hidden).toBe(true)
  await chooseOption(container, 'Answer by', 'loose-answer')
  await chooseOption(container, 'Direction', 'greek-to-english')
  expect(value('How to answer')).toBe('Typing · To English')
  await chooseOption(container, 'Session length', '0')
  expect(value('Session length')).toBe('No limit')
  await chooseOption(container, 'Forms', 'common')
  expect(value('Forms')).toBe('Common forms')
  await act(async () => { row('How to answer').click() })
  expect(panel('How to answer').hidden).toBe(true)
})

test('word chips count words in the chosen chapters and hide types with none', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await openWords(container)
  expect(chip(container, 'Word types', 'Nouns').textContent).toBe('Nouns12')
  expect(chip(container, 'Word types', 'Numbers')).toBeUndefined()
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  expect(summary(container)).toContain('Nouns, dictionary form, choices in mixed directions, 12 prompts')
  expect(chip(container, 'Word types', 'All').getAttribute('aria-pressed')).toBe('false')
})

test('Custom shows only the grammar in the chosen words and narrows to it', async () => {
  const { container, storage } = await mount()
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Verbs').click() })
  await chooseOption(container, 'Forms', 'custom')
  const groups = Array.from(container.querySelectorAll('.custom-forms [role="group"]')).map(g => g.getAttribute('aria-label'))
  expect(groups).toEqual(['Number', 'Tense', 'Person'])
  const all = prompts(container)
  await act(async () => { chip(container, 'Tense', 'Past').click() })
  expect(prompts(container)).toBe(all / 3)
  expect(loadSettings(storage)).toMatchObject({ formsPreset: 'custom', customForms: { tense: ['past'] } })
  await act(async () => { chip(container, 'Tense', 'All').click() })
  expect(prompts(container)).toBe(all)
})

test('starting remembers the chapters, and "Last used" brings them back', async () => {
  const { container, storage } = await mount()
  expect(button(container, 'Last used')).toBeUndefined()
  await toggleChapter(container, 'Communicate')
  await click(container, 'Start')
  expect(loadSettings(storage).lastChapters).toEqual(['2'])
  await click(container, 'Pause')
  expect(container.querySelector('.resume-strip')!.textContent).toContain('Meaning in chapter 2, 0 of 20 answered')
  await click(container, 'Clear')
  await click(container, 'Last used')
  expect(chapterTile(container, 'Communicate').getAttribute('aria-pressed')).toBe('true')
  expect(button(container, 'Last used')).toBeUndefined()
})

test('Start again offers the last setups other than the one chosen now, and starts one in a tap', async () => {
  const { container, storage } = await mount()
  const tiles = () => Array.from(container.querySelectorAll('.recent-setup')).map(tile => tile.textContent)
  await toggleChapter(container, 'Welcome')
  await click(container, 'Start')
  await click(container, 'Pause')
  // The setup just started is the one chosen now, so it is not offered.
  expect(container.textContent).not.toContain('Start again')

  await chooseOption(container, 'Practise', 'accent')
  await toggleChapter(container, 'Welcome')
  await toggleChapter(container, 'Communicate')
  expect(tiles()).toEqual(['MeaningChapter 1, dictionary form, choices in mixed directions, 20 prompts'])
  await click(container, 'Start')
  await click(container, 'Pause')
  expect(tiles()).toEqual(['MeaningChapter 1, dictionary form, choices in mixed directions, 20 prompts'])

  // One tap brings back every choice of that setup and starts it; the Accent setup is offered in its place.
  await act(async () => { (container.querySelector('.recent-setup') as HTMLButtonElement).click() })
  expect(container.querySelector('.review-header')).not.toBeNull()
  expect(loadSettings(storage)).toMatchObject({ activity: 'recall', selectedChapters: ['1'] })
  await click(container, 'Pause')
  expect(tiles()).toEqual(['AccentChapter 2, dictionary form, 20 prompts'])
})

test('the Resume strip follows the saved review, and taps on Study do not read storage', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  const { container } = first
  expect(container.querySelector('.resume-strip')).toBeNull()
  await toggleChapter(container, 'Communicate')
  await click(container, 'Start')
  await click(container, 'Pause')
  expect(container.querySelector('.resume-strip')!.textContent).toContain('Meaning in chapter 2, 0 of 20 answered')

  // Changing the choices on Study neither reads the database nor changes the strip.
  await settle()
  const reads = vi.spyOn(IDBObjectStore.prototype, 'get')
  await toggleChapter(container, 'Welcome')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  await settle()
  expect(reads).not.toHaveBeenCalled()
  reads.mockRestore()
  expect(container.querySelector('.resume-strip')!.textContent).toContain('Meaning in chapter 2, 0 of 20 answered')

  // A new review replaces the saved one, and the strip describes the new one.
  await click(container, 'Start')
  await click(container, 'Pause')
  expect(container.querySelector('.resume-strip')!.textContent).toContain('Meaning in chapters 1, 2, 0 of 20 answered')

  // Once the saved review is gone, the strip goes too.
  await settle()
  await act(async () => { first.root.unmount() })
  const database = await testDatabase()
  await database.writeSession(undefined)
  database.close()
  const second = await mount(storage)
  expect(second.container.querySelector('.resume-strip')).toBeNull()
})

test('Tags appear only when the vocabulary has tags, and narrow the words', async () => {
  const plain = (await mount(new MemoryStorage(), untagged())).container
  expect(plain.querySelector('.disclosure-row')!.textContent).toBe('WordsAll word types')
  await openWords(plain)
  expect(plain.textContent).not.toContain('Tags')
  document.body.replaceChildren()
  const { container, storage } = await mount(new MemoryStorage(), tagged())
  expect(container.querySelector('.disclosure-row')!.textContent).toBe('WordsAll word types and tags')
  await openWords(container)
  expect(chip(container, 'Tags', 'At home').textContent).toBe('At home2')
  await act(async () => { chip(container, 'Tags', 'At home').click() })
  expect(summary(container)).toContain('2 prompts')
  expect(loadSettings(storage).selectedTags).toEqual(['at-home'])
  // The row says what the closed panel holds, so a choice there is never hidden.
  expect(container.querySelector('.disclosure-row')!.textContent).toBe('WordsTags: At home')
})

test('the colour setting switches the palette and persists', async () => {
  const { container, storage } = await mount()
  expect(container.querySelector('.app-shell')!.getAttribute('data-palette')).toBe('blue')
  await click(container, 'Settings')
  const sand = Array.from(container.querySelectorAll('label')).find(l => l.textContent === 'Warm sand')!.querySelector('input')!
  await act(async () => { sand.click() })
  expect(container.querySelector('.app-shell')!.getAttribute('data-palette')).toBe('sand')
  expect(loadSettings(storage).palettePreference).toBe('sand')
})
