import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { defaultLearnerSettings, setupOf } from './localState'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import { buildVocabularyEntries, type VocabularyEntry, type VocabularySources } from './vocabulary'
import { countStudyOptions, describeChapters, deriveVocabularyFilterOptions, reconcileLearnerSettings, filterEligibleEntries, matchesCustomForms, reconcileVocabularySelection } from './selection'

const entry = (chapter: string, pos: PartOfSpeech, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry =>
  testEntry(`${chapter}-${pos}${overrides.isDictionaryForm === false ? '-form' : ''}`, { chapter, chapterTitle: chapter.toUpperCase(), pos, ...overrides })

const published = (): readonly VocabularyEntry[] => {
  const file = (name: string) => readFileSync(resolve(process.cwd(), 'public/vocab', name), 'utf8')
  const sources: VocabularySources = { 'chapters.csv': file('chapters.csv'), 'words.csv': file('words.csv'), 'forms.csv': file('forms.csv') }
  return buildVocabularyEntries(sources).entries
}

describe('dynamic vocabulary filters', () => {
  test('lists chapters in chapters.csv order with titles, and parts of speech in a fixed order', () => {
    const options = deriveVocabularyFilterOptions(published())
    // Read the expected chapters from chapters.csv, so adding a chapter does not break this test.
    const rows = readFileSync(resolve(process.cwd(), 'public/vocab/chapters.csv'), 'utf8').trim().split('\n').slice(1)
      .map((line) => { const [id, ...title] = line.split(','); return [id, title.join(',')] as const })
    const numbered = rows.filter(([id]) => /^\d+$/.test(id)).sort(([a], [b]) => Number(a) - Number(b))
    const named = rows.filter(([id]) => !/^\d+$/.test(id))
    expect(numbered.length).toBeGreaterThan(1)
    expect(named.length).toBeGreaterThan(0)
    expect(options.chapters).toEqual([...numbered, ...named].map(([id]) => id))
    expect(options.chapters.slice(0, 3)).toEqual(['1', '2', '3'])
    expect(Object.fromEntries(options.chapterTitles)).toEqual(Object.fromEntries(rows))
    expect(options.wordTypes[0]).toBe('noun')
    expect(options.wordTypes).toContain('number')
    expect(new Set(options.wordTypes).size).toBe(options.wordTypes.length)
  })

  test('applies no filters, either independent filter, and their intersection', () => {
    const entries = [entry('1', 'noun'), entry('1', 'verb'), entry('2', 'noun'), entry('2', 'verb')]
    expect(filterEligibleEntries(entries, { selectedChapters: [], selectedWordTypes: [] })).toEqual(entries)
    expect(filterEligibleEntries(entries, { selectedChapters: ['1'], selectedWordTypes: [] })).toEqual(entries.slice(0, 2))
    expect(filterEligibleEntries(entries, { selectedChapters: [], selectedWordTypes: ['noun'] })).toEqual([entries[0], entries[2]])
    expect(filterEligibleEntries(entries, { selectedChapters: ['1'], selectedWordTypes: ['noun'] })).toEqual([entries[0]])
  })

  test('the forms preset chooses dictionary forms, everything but the vocative, or every form', () => {
    const dictionary = entry('1', 'noun', { features: { case: 'nom', number: 'sg', gender: 'm' } })
    const genitive = entry('1', 'noun', { id: 'gen', isDictionaryForm: false, features: { case: 'gen', number: 'pl', gender: 'm' } })
    const vocative = entry('1', 'noun', { id: 'voc', isDictionaryForm: false, features: { case: 'voc', number: 'sg', gender: 'm' } })
    const all = [dictionary, genitive, vocative]
    expect(filterEligibleEntries(all, { selectedChapters: [], selectedWordTypes: [], formsPreset: 'dictionary' })).toEqual([dictionary])
    expect(filterEligibleEntries(all, { selectedChapters: [], selectedWordTypes: [], formsPreset: 'common' })).toEqual([dictionary, genitive])
    expect(filterEligibleEntries(all, { selectedChapters: [], selectedWordTypes: [], formsPreset: 'all' })).toEqual(all)
  })

  test('the published vocabulary has one dictionary form per word', () => {
    const entries = published()
    const dictionary = filterEligibleEntries(entries, { selectedChapters: [], selectedWordTypes: [], formsPreset: 'dictionary' })
    expect(dictionary).toHaveLength(new Set(entries.map(item => item.wordId)).size)
  })

  test('allows a valid empty eligible result', () => {
    const entries = [entry('1', 'noun'), entry('2', 'verb')]
    expect(filterEligibleEntries(entries, { selectedChapters: ['1'], selectedWordTypes: ['verb'] })).toEqual([])
  })

  test('reconciles only stale saved choices after a vocabulary refresh', () => {
    const result = reconcileVocabularySelection(
      { selectedChapters: ['removed', '1'], selectedWordTypes: ['removed', 'noun'], selectedTags: ['gone', 'cafe'] },
      { chapters: ['1', '2'], chapterTitles: new Map(), wordTypes: ['noun', 'verb'], tags: ['cafe'] },
    )
    expect(result).toEqual({ selectedChapters: ['1'], selectedWordTypes: ['noun'], selectedTags: ['cafe'] })
  })

  test('tags narrow to words with any chosen tag', () => {
    const cafe = entry('1', 'noun', { id: 'a', tags: ['cafe'] })
    const travel = entry('1', 'noun', { id: 'b', tags: ['travel', 'cafe'] })
    const none = entry('1', 'noun', { id: 'c' })
    expect(filterEligibleEntries([cafe, travel, none], { selectedChapters: [], selectedWordTypes: [], selectedTags: ['travel'] })).toEqual([travel])
    expect(filterEligibleEntries([cafe, travel, none], { selectedChapters: [], selectedWordTypes: [], selectedTags: [] })).toHaveLength(3)
  })

  test('custom forms match the chosen grammar and leave out words with none of it', () => {
    const genPl = entry('1', 'noun', { id: 'g', features: { case: 'gen', number: 'pl', gender: 'm' } })
    const accSg = entry('1', 'noun', { id: 'a', features: { case: 'acc', number: 'sg', gender: 'm' } })
    const past = entry('1', 'verb', { id: 'p', features: { tense: 'past', person: '1', number: 'sg' } })
    const present = entry('1', 'verb', { id: 'r', features: { tense: 'present', person: '1', number: 'sg' } })
    const adverb = entry('1', 'adverb', { id: 'x' })
    const custom = { case: ['gen'], tense: ['past'] }
    expect([genPl, accSg, past, present, adverb].filter(e => matchesCustomForms(e, custom))).toEqual([genPl, past])
    expect([genPl, accSg, past, present, adverb].filter(e => matchesCustomForms(e, { number: ['pl'] }))).toEqual([genPl])
    expect([genPl, adverb].filter(e => matchesCustomForms(e, {}))).toEqual([genPl, adverb])
    expect(filterEligibleEntries([genPl, accSg], { selectedChapters: [], selectedWordTypes: [], formsPreset: 'custom', customForms: { case: ['acc'] } })).toEqual([accSg])
  })

  test('counts words per chapter, per word type within the chosen chapters, and the grammar groups in scope', () => {
    const entries = published()
    const counts = countStudyOptions(entries, { selectedChapters: ['1'], selectedWordTypes: ['verb'] })
    const wordsIn = (chapter: string) => new Set(entries.filter(e => e.chapter === chapter).map(e => e.wordId)).size
    expect(counts.chapters.get('1')).toBe(wordsIn('1'))
    expect(counts.chapters.get('numbers')).toBe(wordsIn('numbers'))
    expect(counts.wordTypes.get('noun')).toBe(new Set(entries.filter(e => e.chapter === '1' && e.pos === 'noun').map(e => e.wordId)).size)
    expect(counts.customGroups.map(g => g.feature)).toEqual(['number', 'tense', 'person'])
    expect(counts.customGroups.find(g => g.feature === 'tense')?.values).toEqual(['present', 'past', 'future'])
  })

  test('describes chosen chapters as ranges, then named chapters', () => {
    const options = { chapters: ['1', '2', '3', '5', '7', '8', 'numbers'], chapterTitles: new Map([['numbers', 'Numbers']]), wordTypes: [], tags: [] }
    expect(describeChapters([], options)).toBe('All chapters')
    expect(describeChapters(['2'], options)).toBe('Chapter 2')
    expect(describeChapters(['1', '2', '3', '5', '7', '8'], options)).toBe('Chapters 1–3, 5, 7, 8')
    expect(describeChapters(['numbers', '2'], options)).toBe('Chapter 2 and Numbers')
    expect(describeChapters(['numbers'], options)).toBe('Numbers')
  })
})

describe('recent setups after a vocabulary refresh', () => {
  test('keep the chapters and tags that still exist; a setup whose chapters are all gone is dropped', () => {
    const options = { chapters: ['1', '2'], chapterTitles: new Map(), wordTypes: ['noun'], tags: ['food'] }
    const kept = setupOf({ ...defaultLearnerSettings, selectedChapters: ['1', '9'], selectedTags: ['food', 'gone'] })
    const gone = setupOf({ ...defaultLearnerSettings, selectedChapters: ['9'] })
    const everything = setupOf({ ...defaultLearnerSettings, activity: 'accent' })
    const reconciled = reconcileLearnerSettings({ ...defaultLearnerSettings, recentSetups: [kept, gone, everything] }, options)
    expect(reconciled.recentSetups).toEqual([{ ...kept, selectedChapters: ['1'], selectedTags: ['food'] }, everything])
  })
})
