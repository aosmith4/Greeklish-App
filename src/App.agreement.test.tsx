import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { agreementNouns, agreementPool, phrase } from './agreement'
import { wordFormsLookup } from './articles'
import { type StorageLike } from './localState'
import { chooseOption, toggleChapter } from './test/ui'
import { vocabFetcher } from './test/vocabFixture'
import { formLabel } from './vocab/hints'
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

/** The adjective forms an Agreement review of Greengrocer (chapter 11) asks with Common forms, and their nouns. */
const all = buildVocabularyEntries(published()).entries
const nouns = agreementNouns(all, ['11'])
const CHAPTER_11 = agreementPool(all.filter(entry => entry.chapter === '11' && entry.features.case !== 'voc'), nouns, wordFormsLookup(all), 'loose-answer')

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
const shown = (container: HTMLElement) => container.querySelector('.prompt-text')!.textContent
const label = (container: HTMLElement) => container.querySelector('.form-hint')!.textContent
const dictionaryOf = (wordId: string) => all.find(form => form.wordId === wordId && form.isDictionaryForm)?.greek
/** The phrase for the prompt on screen: the adjective form with the shown case and number, and the noun shown. */
const rightAnswer = (container: HTMLElement) => {
  const [adjective, noun] = shown(container)!.split(' + ')
  const nounDictionary = noun.split(' ').at(-1)
  for (const entry of CHAPTER_11) {
    if (dictionaryOf(entry.wordId) !== adjective || formLabel(entry.features, 'noun') !== label(container)) continue
    const partner = nouns(entry).find(candidate => dictionaryOf(candidate.wordId) === nounDictionary)
    if (partner) return phrase(entry, partner)
  }
  throw new Error(`no phrase for ${shown(container)}`)
}
/** The letters as Typing compares them (no accents, ς as σ), sorted. */
const letters = (text: string) => Array.from(text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/gu, 'σ')).sort()
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector<HTMLInputElement>('#typed-answer')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click(container, 'Submit answer')
}
const start = async (container: HTMLElement, level: string) => {
  await toggleChapter(container, 'Greengrocer')
  await chooseOption(container, 'Practise', 'agreement')
  await chooseOption(container, 'Forms', 'common')
  await chooseOption(container, 'Answer by', level)
  await click(container, 'Start')
}

test('Agreement shows Answer by but not Direction, and needs adjectives', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'agreement')
  expect(legends(container)).toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(summary(container)).toContain('Agreement needs adjectives')
  await toggleChapter(container, 'Welcome')
  await toggleChapter(container, 'Greengrocer')
  await chooseOption(container, 'Forms', 'common')
  expect(summary(container)).toContain(`${CHAPTER_11.length} prompts`)
})

test('typing the phrase: every letter counts, the article is required, and the review resumes', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await start(first.container, 'loose-answer')
  expect(first.container.querySelector('.eyebrow')!.textContent).toBe('Agreement · Typing')
  expect(shown(first.container)).toMatch(/^\S+ \+ (ο|η|το|οι|τα) \S+$/u)
  expect(first.container.querySelector('.form-instruction')!.textContent).toBe('Give the phrase: article, adjective, noun.')

  const answer = rightAnswer(first.container)
  // Accents are forgiven in Typing.
  await type(first.container, answer.normalize('NFD').replace(/́/gu, ''))
  expect(verdict(first.container)).toBe('Correct!')
  expect(first.container.querySelector('.feedback-form')!.textContent).toBe(` ${answer}, ${label(first.container)}`)
  expect(Object.values((await stored()).forms).map(form => form.c)).toEqual([{ clg: [1, 1] }])

  await click(first.container, 'Next')
  const second = rightAnswer(first.container)
  await type(first.container, second.split(' ').slice(1).join(' '))
  expect(verdict(first.container)).toBe('Not quite.')
  // The phrase typed without its article: the article's letters are marked as missing in the expected answer. They are
  // compared in any order, because before a word that starts as the article ends (τους σ…) the marks are του and " σ".
  expect(first.container.querySelector('.feedback-expected')!.textContent).toBe(`Expected answer: ${second}`)
  const marked = Array.from(first.container.querySelectorAll('.feedback-expected ins'), ins => ins.textContent).join('')
  expect(letters(marked)).toEqual(letters(`${second.split(' ')[0]} `))
  expect(first.container.textContent).toContain('The article is part of the answer.')
  const onScreen = shown(first.container)
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const again = await mount(storage)
  expect(shown(again.container)).toBe(onScreen)
  expect(verdict(again.container)).toBe('Not quite.')
  await click(again.container, 'Pause')
  expect(again.container.querySelector('.resume-strip')!.textContent).toContain(`Agreement in chapter 11, 2 of ${Math.min(20, CHAPTER_11.length)} answered`)
})

test('with Choices, one of three phrases is right and they differ in the adjective', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage)
  await start(container, 'multiple-choice')
  const choices = Array.from(container.querySelectorAll<HTMLButtonElement>('.choices .choice'))
  expect(choices).toHaveLength(3)
  const [article, , noun] = choices[0].textContent!.split(' ')
  for (const choice of choices) expect([choice.textContent!.split(' ')[0], choice.textContent!.split(' ')[2]]).toEqual([article, noun])
  await act(async () => { choices[0].click() })
  expect(container.querySelectorAll('.choices .choice.correct')).toHaveLength(1)
  expect(Object.values((await stored()).forms).map(form => Object.keys(form.c))).toEqual([['cmg']])
})

test('the adjective and "+ the noun" are set on their own lines, and read as one phrase', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Greengrocer')
  await chooseOption(container, 'Practise', 'agreement')
  await click(container, 'Start')
  const parts = Array.from(container.querySelectorAll('.agreement-prompt .agree-part')).map(part => part.textContent)
  expect(parts).toHaveLength(2)
  expect(parts[1]!.startsWith('+ ')).toBe(true)
  expect(container.querySelector('.prompt-text')!.textContent).toBe(`${parts[0]} ${parts[1]}`)
})
