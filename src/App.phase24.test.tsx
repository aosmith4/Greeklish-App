import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { App } from './App'
import { openDatabase } from './database'
import { settle } from './test/database'
import { chooseOption } from './test/ui'
import { defaultLearnerSettings, loadSettings, saveSettings, type StorageLike } from './localState'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const oneEntry = 'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One'
const threeEntries = [oneEntry, 'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two', 'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three'].join('\n')
const responseFor = (rows: string) => vocabFetcher(rows.split('\n'))

/** Without `storage`, the app runs as on a new device: empty settings and an empty database of its own. */
async function renderApp(given?: MemoryStorage, rows = threeEntries, fetcher: (url: string) => Promise<Response> = responseFor(rows)): Promise<{ root: Root; container: HTMLElement; storage: MemoryStorage }> {
  const storage = given ?? new MemoryStorage()
  const database = given ? undefined : openDatabase(new IDBFactory())
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} database={database} loadOptions={{ fetcher }} />) })
  await settle()
  return { root, container, storage }
}

async function select(container: HTMLElement, index: number, value: string) {
  await chooseOption(container, ['Answer by', 'Direction'][index], value)
}

async function begin(container: HTMLElement) {
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Start') as HTMLButtonElement).click() })
}

async function typeAnswer(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  await act(async () => { input.dispatchEvent(new Event('input', { bubbles: true })) })
}

afterEach(() => document.body.replaceChildren())

test('one eligible typed entry continues with a clean next prompt', async () => {
  const { container } = await renderApp(undefined, oneEntry)
  await select(container, 0, 'strict-answer')
  await select(container, 1, 'english-to-greek')
  // One form, so a review with a length would end after it: this one has no limit.
  await chooseOption(container, 'Session length', '0')
  await begin(container)
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await typeAnswer(input, 'wrong')
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(container.textContent).toContain('Expected answer: γεια')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Next') as HTMLButtonElement).click() })
  expect(container.querySelector('#typed-answer')).not.toBeNull()
  expect(container.textContent).not.toContain('Expected answer:')
})

test('beginning again and primary navigation discard review state without changing saved settings', async () => {
  const { container, storage } = await renderApp()
  await select(container, 0, 'strict-answer')
  await select(container, 1, 'english-to-greek')
  await begin(container)
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await typeAnswer(input, 'wrong')
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  // A review shows Pause in place of the tabs; Pause goes to Study, where the tabs are.
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Pause') as HTMLButtonElement).click() })
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('Vocabulary status')
  expect(container.querySelector('#typed-answer')).toBeNull()
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Study') as HTMLButtonElement).click() })
  await begin(container)
  expect((container.querySelector('#typed-answer') as HTMLInputElement).value).toBe('')
  expect(container.textContent).not.toContain('Expected answer:')
  expect(loadSettings(storage)).toMatchObject({ challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek' })
})

test('multiple choice visibly locks all options and identifies correct and incorrect selections', async () => {
  const { container } = await renderApp()
  await select(container, 0, 'multiple-choice')
  await select(container, 1, 'english-to-greek')
  await begin(container)
  const expectedByPrompt: Record<string, string> = { hello: 'γεια', run: 'τρέχω', book: 'βιβλίο' }
  const expected = expectedByPrompt[container.querySelector('#review-title')?.textContent ?? '']
  const incorrect = Array.from(container.querySelectorAll('.choice')).find(button => button.textContent !== expected) as HTMLButtonElement
  await act(async () => { incorrect.click() })
  const choices = Array.from(container.querySelectorAll('.choice')) as HTMLButtonElement[]
  expect(choices.every(choice => choice.disabled)).toBe(true)
  expect(incorrect.classList.contains('incorrect')).toBe(true)
  expect(choices.some(choice => choice.classList.contains('correct'))).toBe(true)
})

test('a correct multiple-choice selection locks every option and identifies the answer', async () => {
  const { container } = await renderApp()
  await select(container, 0, 'multiple-choice')
  await select(container, 1, 'english-to-greek')
  await begin(container)
  const expectedByPrompt: Record<string, string> = { hello: 'γεια', run: 'τρέχω', book: 'βιβλίο' }
  const expected = expectedByPrompt[container.querySelector('#review-title')?.textContent ?? '']
  const correct = Array.from(container.querySelectorAll('.choice')).find(button => button.textContent === expected) as HTMLButtonElement
  await act(async () => { correct.click() })
  const choices = Array.from(container.querySelectorAll('.choice')) as HTMLButtonElement[]
  expect(choices.every(choice => choice.disabled)).toBe(true)
  expect(correct.classList.contains('correct')).toBe(true)
  expect(container.querySelector('.feedback[role="status"]')?.textContent).toContain('Correct!')
})

test('all challenge levels and fixed directions reach their correct UI boundary', async () => {
  for (const level of ['multiple-choice', 'loose-answer', 'strict-answer'] as const) {
    const { root, container } = await renderApp()
    await select(container, 0, level)
    await select(container, 1, 'english-to-greek')
    await begin(container)
    if (level === 'multiple-choice') expect(container.querySelectorAll('.choice')).toHaveLength(3)
    else expect((container.querySelector('#typed-answer') as HTMLInputElement).lang).toBe('el')
    await act(async () => { root.unmount() })
  }
  const { container } = await renderApp()
  await select(container, 0, 'loose-answer')
  await select(container, 1, 'greek-to-english')
  await begin(container)
  expect((container.querySelector('#typed-answer') as HTMLInputElement).lang).toBe('')
})

test('cached vocabulary fallback still supports a full typed review', async () => {
  const storage = new MemoryStorage()
  await renderApp(storage, oneEntry)
  const { container } = await renderApp(storage, oneEntry, async () => { throw new Error('offline') })
  expect(container.textContent).toContain('Using saved vocabulary')
  await select(container, 0, 'loose-answer')
  await select(container, 1, 'english-to-greek')
  await begin(container)
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await typeAnswer(input, 'γεια')
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(container.querySelector('.feedback[role="status"]')?.textContent).toContain('Correct!')
})

test('appearance preferences persist across remounts, including system under light and dark media mocks', async () => {
  const storage = new MemoryStorage()
  const originalMatchMedia = window.matchMedia
  for (const matches of [false, true]) {
    window.matchMedia = ((query: string) => ({ matches: query === '(prefers-color-scheme: dark)' && matches, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia
    saveSettings({ ...defaultLearnerSettings, selectedChapters: [], selectedWordTypes: [], challengeLevel: 'multiple-choice', promptDirectionPreference: 'random', appearancePreference: 'system', formsPreset: 'dictionary', hintPreference: 'always' }, storage)
    const { root, container } = await renderApp(storage)
    expect(container.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('system')
    await act(async () => { root.unmount() })
  }
  window.matchMedia = originalMatchMedia
  const { root, container } = await renderApp(storage)
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings') as HTMLButtonElement).click() })
  await act(async () => { (Array.from(container.querySelectorAll('input')).find(input => input.type === 'radio' && input.parentElement?.textContent === 'Dark') as HTMLInputElement).click() })
  await act(async () => { root.unmount() })
  const remounted = await renderApp(storage)
  expect(remounted.container.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('dark')
})
