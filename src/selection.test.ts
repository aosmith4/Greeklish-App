import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import { buildVocabularyEntries, type VocabularyEntry, type VocabularySources } from './vocabulary'
import { deriveVocabularyFilterOptions, filterEligibleEntries, reconcileVocabularySelection } from './selection'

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
    expect(options.chapters).toEqual(['1', '2', 'numbers'])
    expect(Object.fromEntries(options.chapterTitles)).toEqual({ 1: 'Welcome', 2: 'Communicate', numbers: 'Numbers' })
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
      { selectedChapters: ['removed', '1'], selectedWordTypes: ['removed', 'noun'] },
      { chapters: ['1', '2'], chapterTitles: new Map(), wordTypes: ['noun', 'verb'] },
    )
    expect(result).toEqual({ selectedChapters: ['1'], selectedWordTypes: ['noun'] })
  })
})
