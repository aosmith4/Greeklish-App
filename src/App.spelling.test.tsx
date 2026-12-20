import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { type StorageLike } from './localState'
import { candidateGaps, spellingLookup, spellingPool } from './spelling'
import { chooseOption, toggleChapter } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'
import { buildVocabularyEntries, type VocabularySources } from './vocabulary'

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

/** Chapter 1's dictionary forms with a gap, the prompts a Dictionary Spelling review of Welcome has. */
const CHAPTER_1 = (() => {
  const all = buildVocabularyEntries(published()).entries
  return spellingPool(all.filter(entry => entry.chapter === '1' && entry.isDictionaryForm), spellingLookup(all))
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
const legends = (container: HTMLElement) => Array.from(container.querySelectorAll('legend')).map(legend => legend.textContent)
const summary = (container: HTMLElement) => container.querySelector('.start-summary')!.textContent
const verdict = (container: HTMLElement) => container.querySelector('.feedback-verdict')!.textContent
/** The word on screen with its gap marked, "κ_λός", as the prompt stores it. */
const shown = (container: HTMLElement) => {
  const heading = container.querySelector('.prompt-text')!
  return Array.from(heading.childNodes).map(node => (node as Element).classList?.contains('spelling-gap') ? '_' : node.textContent).join('')
}
/** The right letters for the word on screen. */
const rightAnswer = (container: HTMLElement) => {
  const text = shown(container)
  const gap = CHAPTER_1.flatMap(entry => candidateGaps(entry.greek)).find(candidate => candidate.display === text)
  if (!gap) throw new Error(`no gap ${text}`)
  return gap.answer
}
const answerButtons = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLButtonElement>('.answer-button'))

test('Spelling hides Answer by and Direction and works with dictionary forms', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'spelling')
  expect(legends(container)).not.toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(CHAPTER_1.length).toBeGreaterThan(10)
  expect(summary(container)).toContain(`${CHAPTER_1.length} prompts`)
})

test('tapping the letters: one button is right, the gap shows the answer after, and the review resumes', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await toggleChapter(first.container, 'Welcome')
  await chooseOption(first.container, 'Practise', 'spelling')
  await click(first.container, 'Start')
  expect(first.container.querySelector('.eyebrow')!.textContent).toBe('Spelling')
  expect(shown(first.container)).toContain('_')
  expect(first.container.querySelector('.spelling-meaning')!.textContent).not.toBe('')

  await click(first.container, rightAnswer(first.container))
  expect(verdict(first.container)).toBe('Correct!')
  expect(answerButtons(first.container).filter(b => b.classList.contains('correct'))).toHaveLength(1)
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ pmg: [1, 1] }])

  await click(first.container, 'Next')
  const answer = rightAnswer(first.container)
  const wrong = answerButtons(first.container).find(b => b.textContent !== answer)!.textContent!
  await click(first.container, wrong)
  expect(verdict(first.container)).toBe('Not quite.')
  expect(first.container.querySelector('.feedback-expected')!.textContent).toBe(` Expected answer: ${answer}`)
  // The gap keeps the letters tapped, struck through, beside the right ones.
  expect(first.container.querySelector('.spelling-gap.filled')!.textContent).toBe(`${wrong}${answer}`)
  expect(first.container.querySelector('.spelling-gap del')!.textContent).toBe(wrong)
  expect(first.container.querySelector('.answer-button.incorrect')!.textContent).toBe(wrong)
  const onScreen = first.container.querySelector('.prompt-text')!.textContent
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const again = await mount(storage)
  expect(again.container.querySelector('.prompt-text')!.textContent).toBe(onScreen)
  expect(verdict(again.container)).toBe('Not quite.')
  expect(again.container.querySelector('.answer-button.incorrect')!.textContent).toBe(wrong)
  await click(again.container, 'Pause')
  expect(again.container.querySelector('.resume-strip')!.textContent).toContain(`Spelling in chapter 1, 2 of ${Math.min(20, CHAPTER_1.length)} answered`)
})
