import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { loadSettings, saveSettings, type LearnerSettings, type StorageLike } from './localState'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const rows = [
  'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One',
  'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two',
].join('\n')
const success = vocabFetcher(rows.split('\n'))
const unavailable = async () => { throw new Error('offline') }

async function renderApp(storage: StorageLike, fetcher: (url: string) => Promise<Response> = success): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher }} />) })
  return { root, container }
}

afterEach(() => document.body.replaceChildren())

test('changes the eligible count when a selection changes', async () => {
  const { container } = await renderApp(new MemoryStorage())
  expect(container.textContent).toContain('2 eligible entries')
  await act(async () => { (container.querySelector('input') as HTMLInputElement).click() })
  expect(container.textContent).toContain('1 eligible entry')
})

test('persists challenge and direction changes without changing appearance preference', async () => {
  const storage = new MemoryStorage()
  const original: LearnerSettings = { selectedChapters: [], selectedWordTypes: [], challengeLevel: 'multiple-choice', promptDirectionPreference: 'random', appearancePreference: 'dark', formsPreset: 'dictionary', hintPreference: 'always' }
  saveSettings(original, storage)
  const { container } = await renderApp(storage)
  const selects = container.querySelectorAll('select')
  await act(async () => {
    const level = selects[0] as HTMLSelectElement
    level.value = 'strict-answer'; level.dispatchEvent(new Event('change', { bubbles: true }))
    const direction = selects[1] as HTMLSelectElement
    direction.value = 'greek-to-english'; direction.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(loadSettings(storage)).toMatchObject({ challengeLevel: 'strict-answer', promptDirectionPreference: 'greek-to-english', appearancePreference: 'dark' })
})

test('restores persisted selection settings after remounting', async () => {
  const storage = new MemoryStorage()
  const first = await renderApp(storage)
  await act(async () => { (first.container.querySelector('input') as HTMLInputElement).click() })
  await act(async () => { first.root.unmount() })
  const second = await renderApp(storage)
  expect((second.container.querySelector('input') as HTMLInputElement).checked).toBe(true)
  expect(second.container.textContent).toContain('1 eligible entry')
})

test('reconciles stale saved labels after loading vocabulary without changing other settings', async () => {
  const storage = new MemoryStorage()
  saveSettings({ selectedChapters: ['missing', 'one'], selectedWordTypes: ['missing', 'expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light', formsPreset: 'common', hintPreference: 'tap' }, storage)
  const { container } = await renderApp(storage)
  expect(loadSettings(storage)).toEqual({ selectedChapters: ['one'], selectedWordTypes: ['expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light', formsPreset: 'common', hintPreference: 'tap' })
  expect(container.textContent).toContain('1 eligible entry')
})

test('shows loading, cached fallback, and unavailable states', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const pending = async (url: string) => { await gate; return success(url) }
  const storage = new MemoryStorage()
  const loading = await renderApp(storage, pending)
  expect(loading.container.textContent).toContain('Loading vocabulary')
  await act(async () => { release?.() })
  await act(async () => {})
  expect(loading.container.textContent).toContain('2 eligible entries')
  const fallback = await renderApp(storage, unavailable)
  expect(fallback.container.textContent).toContain('Using saved vocabulary')
  const noData = await renderApp(new MemoryStorage(), unavailable)
  expect(noData.container.textContent).toContain('Vocabulary unavailable')
})

test('continues rendering with broken local storage', async () => {
  const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
  const { container } = await renderApp(broken)
  expect(container.textContent).toContain('2 eligible entries')
})

test('starts a strict Greek typed review and exposes the language hint and accessible feedback', async () => {
  const { container } = await renderApp(new MemoryStorage())
  const [level, direction] = Array.from(container.querySelectorAll('select')) as HTMLSelectElement[]
  await act(async () => {
    level.value = 'strict-answer'; level.dispatchEvent(new Event('change', { bubbles: true }))
    direction.value = 'english-to-greek'; direction.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Begin review') as HTMLButtonElement).click() })
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  expect(input.lang).toBe('el')
  expect(input.inputMode).toBe('text')
  expect(container.textContent).toContain('Switch to your Greek keyboard')
  await act(async () => { input.value = 'wrong'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Expected answer:')
  expect(container.textContent).toContain('Next')
})

test('multiple choice unavailable explains the limitation and keeps a route to exercises', async () => {
  const { container } = await renderApp(new MemoryStorage())
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Begin review') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('Multiple choice is not available')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Change challenge level') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('Choose what to practise')
})

test('multiple choice submits from its choice value and locks choices after feedback', async () => {
  const { container } = await renderApp(new MemoryStorage(), vocabFetcher([...rows.split('\n'), 'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three']))
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Begin review') as HTMLButtonElement).click() })
  const choices = container.querySelectorAll('.choice')
  expect(choices.length).toBe(3)
  await act(async () => { (choices[0] as HTMLButtonElement).click() })
  expect(Array.from(container.querySelectorAll('.choice')).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Correct|Not quite/)
})

test('opens settings and persists the light appearance preference', async () => {
  const storage = new MemoryStorage()
  const { container } = await renderApp(storage)
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Settings') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('Vocabulary status')
  await act(async () => { (Array.from(container.querySelectorAll('input')).find((input) => input.type === 'radio' && input.parentElement?.textContent === 'Light') as HTMLInputElement).click() })
  expect(loadSettings(storage).appearancePreference).toBe('light')
  expect(container.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('light')
})

test('the grammar hint setting and the Forms setting persist', async () => {
  const storage = new MemoryStorage()
  const { container } = await renderApp(storage)
  const forms = container.querySelector('select[aria-label="Forms"]') as HTMLSelectElement
  await act(async () => { forms.value = 'all'; forms.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings') as HTMLButtonElement).click() })
  const tap = Array.from(container.querySelectorAll('label')).find(label => label.textContent === 'Show on tap')?.querySelector('input') as HTMLInputElement
  expect(container.textContent).toContain('Grammar hints')
  await act(async () => { tap.click() })
  expect(loadSettings(storage)).toMatchObject({ formsPreset: 'all', hintPreference: 'tap' })
})
