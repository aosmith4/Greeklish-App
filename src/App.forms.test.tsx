import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { loadSettings, type StorageLike } from './localState'
import { chooseOption, openWords, radioFor, toggleChapter, openStatGroup } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'
import { definiteArticle, type Case, type GrammaticalNumber, type Gender } from './vocab/grammar'
import { formLabel } from './vocab/hints'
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

/**
 * The answer to every noun prompt, from forms.csv: "ο άντρας|acc. pl." → { full: "τους άντρες", bare: "άντρες" }.
 * The prompt shows the dictionary form with its article, and the grammar label of the form to give.
 */
const NOUN_ANSWERS: ReadonlyMap<string, { full: string; bare: string }> = (() => {
  const rows = file('forms.csv').trim().split('\n').slice(1).map(line => line.split(','))
  const nouns = new Set(file('words.csv').trim().split('\n').slice(1).map(line => line.split(',')).filter(cols => cols[4] === 'noun').map(cols => cols[0]))
  const byWord = new Map<string, string[][]>()
  for (const row of rows) if (nouns.has(row[0])) byWord.set(row[0], [...byWord.get(row[0]) ?? [], row])
  const answers = new Map<string, { full: string; bare: string }>()
  for (const forms of byWord.values()) {
    const features = (row: string[]) => ({ case: row[3] as Case, number: row[4] as GrammaticalNumber, gender: row[5] as Gender })
    const dictionary = forms[0]
    const prompt = `${definiteArticle(features(dictionary))} ${dictionary[1]}`
    for (const row of forms) {
      const article = definiteArticle(features(row))
      answers.set(`${prompt}|${formLabel(features(row), 'noun')}`, { full: article ? `${article} ${row[1]}` : row[1], bare: row[1] })
    }
  }
  return answers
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
/** The answer to the noun prompt on screen. */
const answerOnScreen = (container: HTMLElement) => {
  const key = `${container.querySelector('.prompt-text')!.textContent}|${container.querySelector('.form-hint')!.textContent}`
  const answer = NOUN_ANSWERS.get(key)
  if (!answer) throw new Error(`no answer for ${key}`)
  return answer
}
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = async (container: HTMLElement) => { await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }
const startNouns = async (container: HTMLElement, level: string) => {
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'forms')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  await chooseOption(container, 'Forms', 'common')
  await chooseOption(container, 'Answer by', level)
  await click(container, 'Start')
}

test('Form building keeps Answer by, hides Direction, and turns Dictionary off', async () => {
  const { container, storage } = await mount()
  await toggleChapter(container, 'Welcome')
  expect(radioFor(container, 'Forms', 'dictionary').checked).toBe(true)
  await chooseOption(container, 'Practise', 'forms')
  expect(loadSettings(storage).activity).toBe('forms')
  expect(legends(container)).toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(container.textContent).toContain('Pick the form from three forms of the same word.')
  // Dictionary gives Form building nothing to ask, so it is turned off and Common takes its place.
  expect(radioFor(container, 'Forms', 'dictionary').disabled).toBe(true)
  expect(radioFor(container, 'Forms', 'common').checked).toBe(true)
  expect(container.textContent).toContain('Dictionary is off: Form building never asks for the dictionary form')
  expect(buttons(container).find(b => b.textContent === 'Start')!.disabled).toBe(false)

  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  // Chapter 1's 12 nouns, each in 5 forms besides the dictionary form (no vocative under Common).
  expect(summary(container)).toContain('60 prompts')
})

test('typing a noun form: accents are forgiven, the article is required', async () => {
  const { container } = await mount()
  await startNouns(container, 'loose-answer')
  expect(container.querySelector('.eyebrow')!.textContent).toBe('Form building · Typing')
  expect(container.querySelector('.form-instruction')!.textContent).toBe('Give it with its article.')

  const first = answerOnScreen(container)
  await type(container, first.full.normalize('NFD').replace(/\p{M}/gu, ''))
  await submit(container)
  expect(verdict(container)).toBe('Correct!')
  expect(container.textContent).toContain('Meaning:')
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ flg: [1, 1] }])

  await click(container, 'Next')
  const second = answerOnScreen(container)
  await type(container, second.bare)
  await submit(container)
  expect(verdict(container)).toBe('Not quite.')
  expect(container.querySelector('.feedback-expected')!.textContent).toContain(second.full)
  expect(container.textContent).toContain('The article is part of the answer.')
})

test('Choices offer three forms of the same word, and the review resumes after a reload', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startNouns(first.container, 'multiple-choice')
  expect(first.container.querySelector('.eyebrow')!.textContent).toBe('Form building · Choices')
  const choices = Array.from(first.container.querySelectorAll<HTMLButtonElement>('.choice'))
  expect(choices).toHaveLength(3)
  const shown = first.container.querySelector('.prompt-text')!.textContent!
  // Every choice is a form of the shown word, with its article (the vocative has none).
  const wordForms = new Set([...NOUN_ANSWERS].filter(([key]) => key.startsWith(`${shown}|`)).map(([, answer]) => answer.full))
  expect(choices.map(choice => choice.textContent).filter(text => !wordForms.has(text!))).toEqual([])
  const answer = answerOnScreen(first.container)
  await act(async () => { choices.find(choice => choice.textContent === answer.full)!.click() })
  expect(verdict(first.container)).toBe('Correct!')
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const second = await mount(storage)
  expect(second.container.querySelector('.prompt-text')!.textContent).toBe(shown)
  expect(verdict(second.container)).toBe('Correct!')
  await click(second.container, 'Pause')
  await click(second.container, 'Statistics')
  expect((await openStatGroup(second.container, 'By activity')).textContent).toContain('Form buildingInsufficient data (1 answered)')
  await click(second.container, 'Study')
  expect(second.container.querySelector('.resume-strip')!.textContent).toContain('Form building in chapter 1, 1 of 20 answered')
})

test('the instruction is shown on the first three prompts of a review, then left out', async () => {
  const { container } = await mount()
  await startNouns(container, 'multiple-choice')
  for (let index = 1; index <= 3; index += 1) {
    expect(container.querySelector('.form-instruction')!.textContent).toBe('Give it with its article.')
    await act(async () => { (container.querySelector('.choices .choice') as HTMLButtonElement).click() })
    await click(container, 'Next')
  }
  expect(container.querySelector('.prompt-text')).not.toBeNull()
  expect(container.querySelector('.form-instruction')).toBeNull()
})
