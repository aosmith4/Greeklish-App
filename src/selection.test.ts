import { readFile } from 'node:fs/promises'
import { describe, expect, test } from 'vitest'
import { parseVocabularyCsv, type VocabularyEntry } from './vocabulary'
import { deriveVocabularyFilterOptions, filterEligibleEntries, reconcileVocabularySelection } from './selection'

const entry = (chapter: string, Type: string, id = `${chapter}-${Type}`): VocabularyEntry => ({
  id, Chapter: chapter, Type, English_Lemma: '', Greek_Lemma: '', Category: '', Form_Label: '', Article: '', Greek_Form: 'form', Pronoun: '', English_Form: 'meaning',
})

describe('dynamic vocabulary filters', () => {
  test('derives unique, exact source-label options from the supplied CSV in deterministic order', async () => {
    const csv = await readFile('public/Greek Vocab.csv', 'utf8')
    const { entries, diagnostics } = parseVocabularyCsv(csv)
    expect(diagnostics).toEqual([])
    const options = deriveVocabularyFilterOptions(entries)
    expect(options.chapters).toEqual([...options.chapters].sort())
    expect(options.wordTypes).toEqual([...options.wordTypes].sort())
    expect(new Set(options.chapters).size).toBe(options.chapters.length)
    expect(new Set(options.wordTypes).size).toBe(options.wordTypes.length)
    expect(options.chapters).toEqual(expect.arrayContaining(['1 - Welcome', '2 - Communicate', 'Numbers']))
    expect(options.wordTypes).toContain('numbers')
  })

  test('applies no filters, either independent filter, and their intersection', () => {
    const entries = [entry('One', 'noun'), entry('One', 'verb'), entry('Two', 'noun'), entry('Two', 'verb')]
    expect(filterEligibleEntries(entries, { selectedChapters: [], selectedWordTypes: [] })).toEqual(entries)
    expect(filterEligibleEntries(entries, { selectedChapters: ['One'], selectedWordTypes: [] })).toEqual(entries.slice(0, 2))
    expect(filterEligibleEntries(entries, { selectedChapters: [], selectedWordTypes: ['noun'] })).toEqual([entries[0], entries[2]])
    expect(filterEligibleEntries(entries, { selectedChapters: ['One'], selectedWordTypes: ['noun'] })).toEqual([entries[0]])
  })

  test('allows a valid empty eligible result', () => {
    const entries = [entry('One', 'noun'), entry('Two', 'verb')]
    expect(filterEligibleEntries(entries, { selectedChapters: ['One'], selectedWordTypes: ['verb'] })).toEqual([])
  })

  test('reconciles only stale saved labels after a vocabulary refresh', () => {
    const result = reconcileVocabularySelection(
      { selectedChapters: ['Removed chapter', 'One'], selectedWordTypes: ['removed type', 'noun'] },
      { chapters: ['One', 'Two'], wordTypes: ['noun', 'verb'] },
    )
    expect(result).toEqual({ selectedChapters: ['One'], selectedWordTypes: ['noun'] })
  })
})
