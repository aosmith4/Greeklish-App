import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored } from './test/database'
import { loadSettings, type StorageLike } from './localState'
import { chooseOption, openWords, toggleChapter } from './test/ui'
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

/** Chapter 1's nouns and their gender article: άντρας → ο, γάτα → η, παιδί → το. */
const CHAPTER_1_ARTICLES: Record<string, string> = {
  άντρας: 'ο', κύριος: 'ο', σκύλος: 'ο', γάτα: 'η', γυναίκα: 'η', κυρία: 'η', οικογένεια: 'η',
  λιμάνι: 'το', ξενοδοχείο: 'το', παιδί: 'το', σπίτι: 'το', χωριό: 'το',
}
/** The pronouns that fit each spelling of είμαι, from forms.csv. */
const EIMAI_PRONOUNS: Record<string, string[]> = (() => {
  const pronouns: Record<string, string> = { '1sg': 'εγώ', '2sg': 'εσύ', '3sg': 'αυτός/αυτή/αυτό', '1pl': 'εμείς', '2pl': 'εσείς', '3pl': 'αυτοί/αυτές/αυτά' }
  const byGreek: Record<string, string[]> = {}
  for (const row of file('forms.csv').split('\n').filter(line => line.startsWith('eimai,'))) {
    const [, greek, , , number, , , , , person] = row.split(',')
    ;(byGreek[greek] ??= []).push(pronouns[`${person}${number}`])
  }
  return byGreek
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
const promptText = (container: HTMLElement) => container.querySelector('.prompt-text')!.textContent!
const answerButtons = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLButtonElement>('.answer-button'))
const tap = async (container: HTMLElement, value: string) => {
  const b = answerButtons(container).find(item => (item.getAttribute('aria-label') ?? item.textContent) === value)
  if (!b) throw new Error(`no answer button ${value}`)
  await act(async () => { b.click() })
}

test('choosing Articles & pronouns hides Answer by and Direction, and is saved', async () => {
  const { container, storage } = await mount()
  expect(legends(container)).toEqual(expect.arrayContaining(['Practise', 'Answer by', 'Direction']))
  await chooseOption(container, 'Practise', 'articles')
  expect(legends(container)).not.toContain('Answer by')
  expect(legends(container)).not.toContain('Direction')
  expect(container.textContent).toContain('Every article that fits the spelling counts.')
  expect(loadSettings(storage).activity).toBe('articles')
  await chooseOption(container, 'Practise', 'recall')
  expect(legends(container)).toContain('Answer by')
})

test('Dictionary forms practise gender: one prompt per noun, answered with ο η το', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'articles')
  // Chapter 1 has 12 nouns; its verb είμαι has only the dictionary form, which always takes εγώ.
  expect(summary(container)).toContain('12 prompts')
  await click(container, 'Start')

  expect(container.querySelector('.eyebrow')!.textContent).toBe('Articles & pronouns')
  expect(container.textContent).toContain('Which article goes with it?')
  expect(answerButtons(container).map(b => b.textContent)).toEqual(['ο', 'η', 'το'])
  expect(container.querySelector('#typed-answer')).toBeNull()

  const first = promptText(container)
  await tap(container, CHAPTER_1_ARTICLES[first])
  expect(container.querySelector('.feedback-verdict')!.textContent).toBe('Correct!')
  expect(answerButtons(container).every(b => b.disabled)).toBe(true)
  expect(document.activeElement?.textContent).toBe('Next')
  const counts = Object.values((await stored()).forms).map(form => form.c)
  expect(counts).toEqual([{ amg: [1, 1] }])

  await click(container, 'Next')
  const second = promptText(container)
  const wrong = ['ο', 'η', 'το'].find(article => article !== CHAPTER_1_ARTICLES[second])!
  await tap(container, wrong)
  expect(container.querySelector('.feedback-verdict')!.textContent).toBe('Not quite.')
  expect(container.querySelector('.feedback-expected')!.textContent).toContain(CHAPTER_1_ARTICLES[second])
  expect(container.querySelector('.answer-button.incorrect')!.textContent).toBe(wrong)
  expect(container.querySelector('.answer-button.correct')!.textContent).toBe(CHAPTER_1_ARTICLES[second])
})

test('an Articles review resumes after a reload, and Statistics counts it by activity', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await toggleChapter(first.container, 'Welcome')
  await chooseOption(first.container, 'Practise', 'articles')
  await click(first.container, 'Start')
  const shown = promptText(first.container)
  await tap(first.container, CHAPTER_1_ARTICLES[shown])
  await act(async () => { first.root.unmount() })
  first.container.remove()

  const second = await mount(storage)
  expect(promptText(second.container)).toBe(shown)
  expect(second.container.querySelector('.feedback-verdict')!.textContent).toBe('Correct!')
  expect(second.container.querySelector('.answer-button.correct')!.textContent).toBe(CHAPTER_1_ARTICLES[shown])

  await click(second.container, 'Pause')
  await click(second.container, 'Statistics')
  expect(second.container.querySelector('[aria-label="By activity"]')!.textContent).toBe('By activityMeaningNo answers yetArticles & pronounsInsufficient data (1 answered)Form buildingNo answers yetName the formNo answers yetSpellingNo answers yetAccentNo answers yetAgreementNo answers yetListeningNo answers yet')
  expect(second.container.querySelector('[aria-label="By challenge level"]')!.textContent).not.toContain('answered')

  // Study shows what the saved review covers, activity included.
  await click(second.container, 'Study')
  expect(second.container.querySelector('.resume-strip')!.textContent).toContain('Articles & pronouns in chapter 1, 1 of 12 answered')
})

/** Every reading (case, number, gender) of each spelling of chapter 1's nouns, other than the vocative, from the CSV files. */
const CHAPTER_1_NOUN_FORMS = (() => {
  const nouns = new Set(file('words.csv').split('\n').map(line => line.split(',')).filter(cols => cols[4] === 'noun' && cols[7] === '1').map(cols => cols[0]))
  const byGreek = new Map<string, { grammaticalCase: string; number: string; gender: string }[]>()
  for (const [word, greek, , grammaticalCase, number, gender] of file('forms.csv').split('\n').map(line => line.split(','))) {
    if (!nouns.has(word) || grammaticalCase === 'voc') continue
    byGreek.set(greek, [...(byGreek.get(greek) ?? []), { grammaticalCase, number, gender }])
  }
  return byGreek
})()
const ARTICLES: Record<string, Record<string, [string, string, string]>> = {
  sg: { nom: ['ο', 'η', 'το'], acc: ['τον', 'την', 'το'], gen: ['του', 'της', 'του'] },
  pl: { nom: ['οι', 'οι', 'τα'], acc: ['τους', 'τις', 'τα'], gen: ['των', 'των', 'των'] },
}
const article = ({ grammaticalCase, number, gender }: { grammaticalCase: string; number: string; gender: string }) => ARTICLES[number][grammaticalCase]['mfn'.indexOf(gender)]
/** The grammar of each marked cell, from its place in the table: "acc pl f". */
const markedCells = (container: HTMLElement, mark: 'correct' | 'incorrect') => Array.from(container.querySelectorAll('.article-table')).flatMap((table, t) =>
  Array.from(table.querySelectorAll('tbody tr')).flatMap((row, r) => Array.from(row.querySelectorAll('button')).flatMap((cell, g) =>
    cell.classList.contains(mark) ? [`${['nom', 'acc', 'gen'][r]} ${['sg', 'pl'][t]} ${'mfn'[g]}`] : [])))

test('with every article in play, the buttons are the article table, and an answer is marked in its own cells', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'articles')
  await chooseOption(container, 'Forms', 'common')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Nouns').click() })
  await click(container, 'Start')
  const rows = (index: number) => Array.from(container.querySelectorAll('.article-table')[index].querySelectorAll('tbody tr')).map(row => Array.from(row.querySelectorAll('button')).map(b => b.textContent).join(' '))
  expect(Array.from(container.querySelectorAll('.article-table caption')).map(caption => caption.textContent)).toEqual(['Singular', 'Plural'])
  expect(rows(0)).toEqual(['ο η το', 'τον την το', 'του της του'])
  expect(rows(1)).toEqual(['οι οι τα', 'τους τις τα', 'των των των'])

  // A right answer: every cell of the shown spelling's readings is marked, and only those (το for παιδί is nom. and acc. sg. n).
  const readings = CHAPTER_1_NOUN_FORMS.get(promptText(container))!
  await tap(container, article(readings[0]))
  expect(container.querySelector('.feedback-verdict')!.textContent).toBe('Correct!')
  expect(markedCells(container, 'correct').sort()).toEqual(readings.map(r => `${r.grammaticalCase} ${r.number} ${r.gender}`).sort())

  // A wrong answer is marked once, in the word's gender column when the article is there.
  await click(container, 'Next')
  const next = CHAPTER_1_NOUN_FORMS.get(promptText(container))!
  const right = new Set(next.map(article))
  const wrong = ['ο', 'η', 'το', 'τον', 'την', 'του', 'της', 'οι', 'τα', 'τους', 'τις', 'των'].find(value => !right.has(value))!
  await tap(container, wrong)
  expect(container.querySelector('.feedback-verdict')!.textContent).toBe('Not quite.')
  expect(markedCells(container, 'incorrect')).toHaveLength(1)
  expect(markedCells(container, 'correct').sort()).toEqual(next.map(r => `${r.grammaticalCase} ${r.number} ${r.gender}`).sort())
})

test('verb forms are answered with the subject pronoun; every pronoun that fits counts', async () => {
  const { container } = await mount()
  await toggleChapter(container, 'Welcome')
  await chooseOption(container, 'Practise', 'articles')
  await openWords(container)
  await act(async () => { chip(container, 'Word types', 'Verbs').click() })
  expect(summary(container)).toContain('needs nouns, or verbs in more than one form')
  expect(buttons(container).find(b => b.textContent === 'Start')!.disabled).toBe(true)

  await chooseOption(container, 'Forms', 'common')
  // 18 forms of είμαι; the 3rd singular and plural are spelled alike in each tense, so 15 prompts.
  expect(summary(container)).toContain('15 prompts')
  await click(container, 'Start')
  expect(container.textContent).toContain('Which pronoun goes with it?')
  expect(answerButtons(container).map(b => b.textContent)).toEqual(['εγώ', 'εσύ', 'αυτός/ή/ό', 'εμείς', 'εσείς', 'αυτοί/ές/ά'])

  for (let index = 0; index < 15; index += 1) {
    const shown = promptText(container)
    const fitting = EIMAI_PRONOUNS[shown]
    expect(fitting, shown).toBeDefined()
    await tap(container, fitting[fitting.length - 1])
    expect(container.querySelector('.feedback-verdict')!.textContent, shown).toBe('Correct!')
    expect(container.querySelectorAll('.answer-button.correct')).toHaveLength(new Set(fitting).size)
    await click(container, 'Next')
  }
  const totals = Object.values((await stored()).forms).reduce((sum, form) => sum + (form.c.amg?.[0] ?? 0), 0)
  expect(totals).toBe(15)
  // Fifteen forms make a review of 15 prompts: after the last, it ends with how it went, and is no longer saved.
  expect(container.querySelector('.summary-score')!.textContent).toBe('15 of 15right first time')
  expect(container.textContent).toContain('Nothing missed.')
  expect((await stored()).session).toBeUndefined()
})
