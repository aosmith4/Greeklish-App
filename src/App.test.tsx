import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { defaultLearnerSettings, loadSettings, saveSettings, type LearnerSettings, type StorageLike } from './localState'
import { IDBFactory } from 'fake-indexeddb'
import { settle, stored } from './test/database'
import { chooseOption } from './test/ui'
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
  await settle()
  return { root, container }
}

afterEach(() => document.body.replaceChildren())

test('changes the eligible count when a selection changes', async () => {
  const { container } = await renderApp(new MemoryStorage())
  expect(container.textContent).toContain('2 prompts')
  await act(async () => { (container.querySelector('.chapter-tile') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('1 prompt')
})

test('persists challenge and direction changes without changing appearance preference', async () => {
  const storage = new MemoryStorage()
  const original: LearnerSettings = { ...defaultLearnerSettings, selectedChapters: [], selectedWordTypes: [], challengeLevel: 'multiple-choice', promptDirectionPreference: 'random', appearancePreference: 'dark', formsPreset: 'dictionary', hintPreference: 'always' }
  saveSettings(original, storage)
  const { container } = await renderApp(storage)
  await chooseOption(container, 'Answer by', 'strict-answer')
  await chooseOption(container, 'Direction', 'greek-to-english')
  expect(loadSettings(storage)).toMatchObject({ challengeLevel: 'strict-answer', promptDirectionPreference: 'greek-to-english', appearancePreference: 'dark' })
})

test('restores persisted selection settings after remounting', async () => {
  const storage = new MemoryStorage()
  const first = await renderApp(storage)
  await act(async () => { (first.container.querySelector('.chapter-tile') as HTMLButtonElement).click() })
  await act(async () => { first.root.unmount() })
  const second = await renderApp(storage)
  expect(second.container.querySelector('.chapter-tile')?.getAttribute('aria-pressed')).toBe('true')
  expect(second.container.textContent).toContain('1 prompt')
})

test('reconciles stale saved labels after loading vocabulary without changing other settings', async () => {
  const storage = new MemoryStorage()
  saveSettings({ ...defaultLearnerSettings, selectedChapters: ['missing', 'one'], selectedWordTypes: ['missing', 'expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light', formsPreset: 'common', hintPreference: 'tap' }, storage)
  const { container } = await renderApp(storage)
  expect(loadSettings(storage)).toEqual({ ...defaultLearnerSettings, selectedChapters: ['one'], selectedWordTypes: ['expression'], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek', appearancePreference: 'light', formsPreset: 'common', hintPreference: 'tap' })
  expect(container.textContent).toContain('1 prompt')
})

test('shows loading, cached fallback, and unavailable states', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const pending = async (url: string) => { await gate; return success(url) }
  const storage = new MemoryStorage()
  const loading = await renderApp(storage, pending)
  expect(loading.container.textContent).toContain('Loading vocabulary')
  await act(async () => { release?.() })
  await settle()
  expect(loading.container.textContent).toContain('2 prompts')
  const fallback = await renderApp(storage, unavailable)
  expect(fallback.container.textContent).toContain('Using saved vocabulary')
  // A device with nothing saved: its own empty database.
  globalThis.indexedDB = new IDBFactory()
  const noData = await renderApp(new MemoryStorage(), unavailable)
  expect(noData.container.textContent).toContain('Vocabulary unavailable')
})

test('continues rendering with broken local storage', async () => {
  const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
  const { container } = await renderApp(broken)
  expect(container.textContent).toContain('2 prompts')
})

test('starts a strict Greek typed review and exposes the language hint and accessible feedback', async () => {
  const { container } = await renderApp(new MemoryStorage())
  await chooseOption(container, 'Answer by', 'strict-answer')
  await chooseOption(container, 'Direction', 'english-to-greek')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start') as HTMLButtonElement).click() })
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  expect(input.lang).toBe('el')
  expect(input.inputMode).toBe('text')
  expect(container.textContent).toContain('Switch to your Greek keyboard')
  await act(async () => { input.value = 'wrong'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Expected answer:')
  expect(container.textContent).toContain('Next')
})

test('a typed answer keeps the field focused, and Enter or Next moves on without leaving it', async () => {
  const { container } = await renderApp(new MemoryStorage())
  await chooseOption(container, 'Answer by', 'loose-answer')
  // Two forms: a review with a length would end after two prompts, and this one runs three.
  await chooseOption(container, 'Session length', '0')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start') as HTMLButtonElement).click() })
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  // The prototype's setter, so React sees the change (setting input.value directly hides it from React).
  const typeText = (text: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) }
  const typeAndSubmit = async () => {
    await act(async () => { input.focus(); typeText('wrong') })
    await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  }

  // Submit answer waits in the action bar at the bottom of the screen; after an answer, Next takes its place.
  expect(container.querySelector('.action-bar')!.textContent).toBe('Submit answer')
  await typeAndSubmit()
  expect(container.querySelector('.feedback')).not.toBeNull()
  expect(container.querySelector('.action-bar')!.textContent).toBe('Next')
  // The only button in the feedback is Count as correct, which keeps the field's focus when tapped.
  expect(Array.from(container.querySelectorAll('.feedback button')).map(button => button.textContent)).toEqual(['Count as correct'])
  expect(input.className).toBe('answer-wrong')
  // Read-only, not disabled: the field keeps focus (and a phone its keyboard) and still shows what was typed.
  expect(input.readOnly).toBe(true)
  expect(input.disabled).toBe(false)
  expect(input.value).toBe('wrong')
  expect(document.activeElement).toBe(input)
  // Typing during feedback changes nothing.
  await act(async () => { typeText('changed') })
  expect(input.value).toBe('wrong')

  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
  expect(container.querySelector('.feedback')).toBeNull()
  expect(container.querySelector('#typed-answer')).toBe(input)
  expect(input.readOnly).toBe(false)
  expect(input.value).toBe('')
  expect(document.activeElement).toBe(input)

  // A tap on Next also leaves focus in the field. A held-down Enter (a key repeat) does not skip the feedback.
  await typeAndSubmit()
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })) })
  expect(container.querySelector('.feedback')).not.toBeNull()
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Next') as HTMLButtonElement).click() })
  expect(container.querySelector('.feedback')).toBeNull()
  expect(document.activeElement).toBe(input)
  expect(input.readOnly).toBe(false)
})

test('a review shows how far it has got, ends with what was missed, and practises it again', async () => {
  const storage = new MemoryStorage()
  const { container } = await renderApp(storage)
  await chooseOption(container, 'Answer by', 'loose-answer')
  await chooseOption(container, 'Direction', 'greek-to-english')
  const button = (text: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent === text)
  const click = async (text: string) => { await act(async () => { button(text)!.click() }) }
  const input = () => container.querySelector('#typed-answer') as HTMLInputElement
  const meaning: Record<string, string> = { γεια: 'hello', τρέχω: 'run' }
  const reply = async (right: boolean) => {
    const text = right ? meaning[container.querySelector('#review-title')!.textContent!] : 'wrong'
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text); input().dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  }
  const count = () => container.querySelector('.review-count')!.textContent

  // Two forms make a review of two prompts. The header replaces the tabs with Pause and the count.
  await click('Start')
  expect(container.querySelector('nav')).toBeNull()
  expect(count()).toBe('0 of 2')
  const missed = container.querySelector('#review-title')!.textContent!
  await reply(false)
  expect(count()).toBe('1 of 2')
  expect(container.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('1')
  await click('Next')
  await reply(true)
  await click('Next')

  // The end: the score, the form missed with its meaning, and no saved review to resume.
  expect(container.querySelector('.summary-score')!.textContent).toBe('1 of 2right first time')
  expect(container.querySelector('.missed-list')!.textContent).toBe(`${missed}${meaning[missed]}`)
  expect((await stored()).session).toBeUndefined()
  expect(document.activeElement?.textContent).toBe('Practise this one again')

  // Practising what was missed is a review of that form alone.
  await click('Practise this one again')
  expect(count()).toBe('0 of 1')
  expect(container.querySelector('#review-title')!.textContent).toBe(missed)
  await reply(true)
  await click('Next')
  expect(container.querySelector('.summary-score')!.textContent).toBe('1 of 1right first time')
  expect(container.textContent).toContain('Nothing missed.')
  expect(button('Start another')).toBeDefined()
  await click('Back to Study')
  expect(container.querySelector('.study')).not.toBeNull()
  expect(container.querySelector('.resume-strip')).toBeNull()
})

/** Typed Meaning, Greek to English, over the two forms; returns helpers for a review. */
async function typedReview(sessionLength: string) {
  const { container } = await renderApp(new MemoryStorage())
  await chooseOption(container, 'Answer by', 'loose-answer')
  await chooseOption(container, 'Direction', 'greek-to-english')
  await chooseOption(container, 'Session length', sessionLength)
  const button = (text: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent === text)
  const click = async (text: string) => { await act(async () => { button(text)!.click() }) }
  const input = () => container.querySelector('#typed-answer') as HTMLInputElement
  const meaning: Record<string, string> = { γεια: 'hello', τρέχω: 'run' }
  const reply = async (right: boolean) => {
    const text = right ? meaning[container.querySelector('#review-title')!.textContent!] : 'wrong'
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text); input().dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  }
  return { container, button, click, reply, meaning }
}

test('End review ends a review with no limit and shows how it went; with nothing answered it goes back to Study', async () => {
  const { container, button, click, reply, meaning } = await typedReview('0')
  await click('Start')
  expect(container.querySelector('.review-count')!.textContent).toBe('0 answered')
  // With nothing answered there is nothing to show: Study, and no review to resume.
  await click('End review')
  expect(container.querySelector('.study')).not.toBeNull()
  expect(container.querySelector('.resume-strip')).toBeNull()
  expect((await stored()).session).toBeUndefined()

  await click('Start')
  const missed = container.querySelector('#review-title')!.textContent!
  await reply(false)
  await click('Next')
  await reply(true)
  await click('Next')
  // The third prompt is on screen, unanswered; it is not counted.
  await click('End review')
  expect(container.querySelector('.summary-score')!.textContent).toBe('1 of 2right first time')
  expect(container.querySelector('.missed-list')!.textContent).toBe(`${missed}${meaning[missed]}`)
  expect((await stored()).session).toBeUndefined()
  expect(button('Practise this one again')).toBeDefined()
  await click('Back to Study')
  expect(container.querySelector('.resume-strip')).toBeNull()
})

test('Count as correct turns a wrong answer into a right one: the verdict, the score and what was missed', async () => {
  const { container, button, click, reply } = await typedReview('10')
  await click('Start')
  await reply(false)
  const feedback = () => container.querySelector('.feedback')!
  expect(feedback().querySelector('.feedback-verdict')!.textContent).toBe('Not quite.')
  await click('Count as correct')
  expect(feedback().className).toContain('correct-feedback')
  expect(feedback().querySelector('.feedback-verdict')!.textContent).toBe('Counted as correct.')
  expect((container.querySelector('#typed-answer') as HTMLInputElement).className).toBe('answer-correct')
  // The expected answer stays, and the link has gone.
  expect(feedback().textContent).toContain('Expected answer')
  expect(button('Count as correct')).toBeUndefined()
  await click('Next')
  await reply(true)
  // A right answer has nothing to count.
  expect(button('Count as correct')).toBeUndefined()
  await click('Next')
  expect(container.querySelector('.summary-score')!.textContent).toBe('2 of 2right first time')
  expect(container.textContent).toContain('Nothing missed.')
})

test('multiple choice unavailable explains the limitation and keeps a route to exercises', async () => {
  const { container } = await renderApp(new MemoryStorage())
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start') as HTMLButtonElement).click() })
  expect(container.textContent).toContain('Multiple choice is not available')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Change challenge level') as HTMLButtonElement).click() })
  expect(container.querySelector('.study')).not.toBeNull()
})

test('multiple choice submits from its choice value and locks choices after feedback', async () => {
  const { container } = await renderApp(new MemoryStorage(), vocabFetcher([...rows.split('\n'), 'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three']))
  await act(async () => { (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start') as HTMLButtonElement).click() })
  const choices = container.querySelectorAll('.choice')
  expect(choices.length).toBe(3)
  // A choice is the answer, so the action bar appears only with Next.
  expect(container.querySelector('.action-bar')).toBeNull()
  await act(async () => { (choices[0] as HTMLButtonElement).click() })
  expect(container.querySelector('.action-bar')!.textContent).toBe('Next')
  expect(Array.from(container.querySelectorAll('.choice')).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Correct|Not quite/)
  // Focus moves to Next, so Enter or Space goes on.
  expect(document.activeElement?.textContent).toBe('Next')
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
  await chooseOption(container, 'Forms', 'all')
  await act(async () => { (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Settings') as HTMLButtonElement).click() })
  const tap = Array.from(container.querySelectorAll('label')).find(label => label.textContent === 'Show on tap')?.querySelector('input') as HTMLInputElement
  expect(container.textContent).toContain('Grammar hints')
  await act(async () => { tap.click() })
  expect(loadSettings(storage)).toMatchObject({ formsPreset: 'all', hintPreference: 'tap' })
})
