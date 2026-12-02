import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { loadSettings, saveSettings, type LearnerSettings, type StorageLike } from './localState'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const headers = 'English_Lemma,Greek_Lemma,Type,Category,Form_Label,Article,Greek_Form,Pronoun,English_Form,Chapter'
const rows = [
  'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One',
  'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two',
].join('\n')
const csv = `${headers}\n${rows}`
const success = async () => new Response(csv, { status: 200 })
const unavailable = async () => { throw new Error('offline') }

async function renderApp(storage: StorageLike, fetcher = success): Promise<{ root: Root; container: HTMLElement }> {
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
  const original: LearnerSettings = { selectedChapters: [], selectedWordTypes: [], challengeLevel: 'multiple-choice', promptDirectionPreference: 'random', appearancePreference: 'dark' }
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
  saveSettings({ selectedChapters: ['Missing', 'One'], selectedWordTypes: ['missing', 'expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light' }, storage)
  const { container } = await renderApp(storage)
  expect(loadSettings(storage)).toEqual({ selectedChapters: ['One'], selectedWordTypes: ['expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light' })
  expect(container.textContent).toContain('1 eligible entry')
})

test('shows loading, cached fallback, and unavailable states', async () => {
  let resolveFetch: ((response: Response) => void) | undefined
  const pending = () => new Promise<Response>((resolve) => { resolveFetch = resolve })
  const storage = new MemoryStorage()
  const loading = await renderApp(storage, pending)
  expect(loading.container.textContent).toContain('Loading vocabulary')
  await act(async () => { resolveFetch?.(new Response(csv, { status: 200 })) })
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
