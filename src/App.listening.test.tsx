import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { defaultLearnerSettings, saveSettings, type StorageLike } from './localState'
import { createFakeSpeech, type FakeSpeech } from './test/speechFakes'
import { chooseOption, radioFor } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

// καλή and καλοί are two words here that sound the same; the others sound like nothing else.
const meanings: Record<string, string> = { καλή: 'nice', καλοί: 'kind', νερό: 'water', ψωμί: 'bread', σπίτι: 'house' }
const rows = Object.entries(meanings).map(([greek, english]) => `${english},${greek},expression,Indeclinable,Base,,${greek},,${english},1`)
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }

async function mount(fake: FakeSpeech, storage: StorageLike = new MemoryStorage()) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} speech={fake.speech} random={makeRandom()} loadOptions={{ fetcher: vocabFetcher(rows) }} />) })
  await settle()
  return container
}
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text)
const click = async (container: HTMLElement, text: string) => {
  const found = button(container, text)
  if (!found) throw new Error(`no button ${text}`)
  await act(async () => { found.click() })
}
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
}
const card = (container: HTMLElement) => container.querySelector('.review-card')!
const hasGreek = (text: string) => /[\u0370-\u03ff\u1f00-\u1fff]/u.test(text)
const lastSpoken = (fake: FakeSpeech) => fake.spoken.at(-1)?.text

test('without a Greek voice Listening is turned off, with the reason', async () => {
  const container = await mount(createFakeSpeech([]))
  expect(radioFor(container, 'Practise', 'listening').disabled).toBe(true)
  // The reason is on the tile, read with it, and not in a note above every tile.
  const radio = radioFor(container, 'Practise', 'listening')
  expect(document.getElementById(radio.getAttribute('aria-describedby')!)!.textContent).toBe('Needs a Greek voice. See Settings.')
  expect(container.querySelector('.study')!.textContent).not.toContain('Listening is off')

  // Settings saved with Listening chosen: Start is off and says why.
  const storage = new MemoryStorage()
  saveSettings({ ...defaultLearnerSettings, activity: 'listening' }, storage)
  const again = await mount(createFakeSpeech([]), storage)
  expect(button(again, 'Start')!.disabled).toBe(true)
  expect(again.querySelector('.start-summary')!.textContent).toContain('Listening is off')
})

test('the form plays from the Start tap and is not shown; a meaning of a word that sounds the same counts; the Greek is shown after', async () => {
  const fake = createFakeSpeech()
  const container = await mount(fake)
  await chooseOption(container, 'Practise', 'listening')
  expect(Array.from(container.querySelectorAll('legend')).map(legend => legend.textContent)).not.toContain('Direction')
  await chooseOption(container, 'Answer by', 'loose-answer')
  await click(container, 'Start')

  // Played by the tap that started the review, and nothing Greek on screen.
  const heard = lastSpoken(fake)!
  expect(Object.keys(meanings)).toContain(heard)
  expect(card(container).querySelector('.eyebrow')!.textContent).toBe('Listening · Typing')
  expect(card(container).querySelector('h2')!.textContent).toBe('What does it mean?')
  expect(hasGreek(card(container).textContent!)).toBe(false)

  // The large speaker plays it again.
  const before = fake.spoken.length
  await act(async () => { (card(container).querySelector('.listen-button') as HTMLButtonElement).click() })
  expect(fake.spoken.length).toBe(before + 1)
  expect(lastSpoken(fake)).toBe(heard)

  // καλή and καλοί sound the same, so each one's meaning is right for the other.
  const answer = heard === 'καλή' ? 'kind' : heard === 'καλοί' ? 'nice' : meanings[heard]
  await type(container, answer)
  expect(card(container).querySelector('.feedback')!.textContent).toContain('Correct!')
  expect(card(container).querySelector('h2')!.textContent).toBe(heard)
  expect(card(container).querySelector('.feedback-form')!.textContent).toContain(heard)
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ hle: [1, 1] }])

  // Next plays the next form from its own tap.
  await click(container, 'Next')
  expect(lastSpoken(fake)).not.toBe(heard)
  expect(card(container).querySelector('h2')!.textContent).toBe('What does it mean?')
})

test('a wrong answer shows the expected meaning and the Greek', async () => {
  const fake = createFakeSpeech()
  const container = await mount(fake)
  await chooseOption(container, 'Practise', 'listening')
  await chooseOption(container, 'Answer by', 'loose-answer')
  await click(container, 'Start')
  const heard = lastSpoken(fake)!
  await type(container, 'something else')
  const feedback = card(container).querySelector('.feedback')!.textContent!
  expect(feedback).toContain('Not quite.')
  expect(feedback).toContain(`Expected answer: ${meanings[heard]}`)
  expect(card(container).querySelector('h2')!.textContent).toBe(heard)
})
