import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { type StorageLike } from './localState'
import { accentPool, accentTargets, accentWord, candidateTargets } from './accent'
import { spellingLookup } from './spelling'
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

/** Chapter 1's dictionary forms with a word to ask, the prompts a Dictionary Accent review of Welcome has. */
const CHAPTER_1 = (() => {
  const all = buildVocabularyEntries(published()).entries
  return accentPool(all.filter(entry => entry.chapter === '1' && entry.isDictionaryForm), spellingLookup(all))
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
/** The position of the right syllable for the word on screen. */
const rightAnswer = (container: HTMLElement) => {
  const text = container.querySelector('.prompt-text')!.textContent
  const target = CHAPTER_1.flatMap(entry => candidateTargets(entry.greek)).find(candidate => candidate.display === text)
  if (!target) throw new Error(`no word ${text}`)
  return target.answer
}
const answerButtons = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLButtonElement>('.answer-button'))

test('Accent hides Answer by and Direction and works with dictionary forms', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'accent')
  expect(legends(container)).not.toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(CHAPTER_1.length).toBeGreaterThan(10)
  expect(summary(container)).toContain(`${CHAPTER_1.length} prompts`)
})

test('tapping a syllable: one is right, the accent is shown after, and the review resumes', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await toggleChapter(first.container, 'Welcome')
  await chooseOption(first.container, 'Practise', 'accent')
  await click(first.container, 'Start')
  expect(first.container.querySelector('.eyebrow')!.textContent).toBe('Accent')
  const unaccented = first.container.querySelector('.prompt-text')!.textContent!
  expect(unaccented.normalize('NFD')).not.toContain('\u0301')
  expect(answerButtons(first.container).length).toBeGreaterThan(1)
  // The word itself is the control: its syllables are the buttons, in place, and it is not printed twice.
  expect(first.container.querySelectorAll('.prompt-text .answer-button')).toHaveLength(answerButtons(first.container).length)
  expect(first.container.querySelector('.answer-rows')).toBeNull()

  await act(async () => { answerButtons(first.container)[rightAnswer(first.container)].click() })
  expect(verdict(first.container)).toBe('Correct!')
  expect(answerButtons(first.container).filter(b => b.classList.contains('correct'))).toHaveLength(1)
  expect(first.container.querySelector('.prompt-text .correct')!.textContent!.normalize('NFD')).toContain('\u0301')
  // After an answer the word is shown with its accent.
  expect(first.container.querySelector('.prompt-text')!.textContent!.normalize('NFD')).toContain('\u0301')
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ tmg: [1, 1] }])

  await click(first.container, 'Next')
  const answer = rightAnswer(first.container)
  const wrong = answer === 0 ? 1 : 0
  const accented = CHAPTER_1.find(entry => candidateTargets(entry.greek).some(target => target.display === first.container.querySelector('.prompt-text')!.textContent))!.greek
  await act(async () => { answerButtons(first.container)[wrong].click() })
  expect(verdict(first.container)).toBe('Not quite.')
  expect(first.container.querySelector('.feedback-expected')!.textContent).toBe(` Expected answer: ${accented}`)
  expect(answerButtons(first.container)[wrong].classList).toContain('incorrect')
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const again = await mount(storage)
  expect(again.container.querySelector('.prompt-text')!.textContent).toBe(accented)
  expect(verdict(again.container)).toBe('Not quite.')
  expect(answerButtons(again.container)[wrong].classList).toContain('incorrect')
  expect(again.container.querySelector('.review-count')!.textContent).toBe(`2 of ${Math.min(20, CHAPTER_1.length)}`)
  await click(again.container, 'Pause')
  expect(again.container.querySelector('.resume-strip')!.textContent).toContain(`Accent in chapter 1, 2 of ${Math.min(20, CHAPTER_1.length)} answered`)
})

test('every word Accent can ask, in the whole vocabulary, is found in place and spelled back with its accent', () => {
  const all = buildVocabularyEntries(published()).entries
  const spellings = spellingLookup(all)
  let asked = 0
  for (const entry of all) {
    for (const target of accentTargets(entry, spellings)) {
      const word = accentWord(target.display, entry.greek, target.syllables)
      expect(word, `${entry.id} ${target.display}`).toBeDefined()
      expect(`${word!.before}${word!.accented.join('')}${word!.after}`).toBe(entry.greek.normalize('NFC'))
      asked += 1
    }
  }
  expect(asked).toBeGreaterThan(1000)
})
