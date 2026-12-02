import { describe, expect, it } from 'vitest'
import type { VocabularyEntry } from './vocabulary'
import { createMultipleChoiceOptions, createReviewPrompt, createReviewRotation, createReviewSession } from './reviewEngine'

const entry = (id: string, Type: string, english = `English ${id}`, greek = `Ελληνικά ${id}`): VocabularyEntry => ({
  id, Type, English_Form: english, Greek_Form: greek,
  English_Lemma: english, Greek_Lemma: greek, Category: '', Form_Label: '', Article: '', Pronoun: '', Chapter: '1',
})

const entries = [entry('one', 'noun'), entry('two', 'noun'), entry('three', 'noun'), entry('four', 'verb')]
const alwaysLow = () => 0

describe('review engine', () => {
  it('uses the correct source and expected answer for each fixed direction', () => {
    const englishToGreek = createReviewPrompt(entries[0], entries, 'strict-answer', 'english-to-greek', alwaysLow)
    const greekToEnglish = createReviewPrompt(entries[0], entries, 'loose-answer', 'greek-to-english', alwaysLow)

    expect(englishToGreek).toMatchObject({ promptText: 'English one', expectedAnswer: 'Ελληνικά one', requiredAnswerLanguage: 'Greek' })
    expect(greekToEnglish).toMatchObject({ promptText: 'Ελληνικά one', expectedAnswer: 'English one', requiredAnswerLanguage: 'English' })
  })

  it('creates a deterministic, non-mutating session rotation with an injected random source', () => {
    const original = [...entries]
    expect(createReviewRotation(entries, alwaysLow).map((item) => item.id)).toEqual(['two', 'three', 'four', 'one'])
    expect(entries).toEqual(original)
  })

  it('keeps random directions balanced enough to include both and never emits three in a row', () => {
    const session = createReviewSession({ eligibleEntries: Array.from({ length: 12 }, (_, index) => entry(String(index), 'noun')), challengeLevel: 'strict-answer', promptDirectionPreference: 'random', random: () => 0.99 })
    const directions = Array.from({ length: 12 }, () => session.nextPrompt()).flatMap((result) => result.status === 'ready' ? [result.prompt.direction] : [])

    expect(new Set(directions)).toEqual(new Set(['english-to-greek', 'greek-to-english']))
    for (let index = 2; index < directions.length; index += 1) expect(new Set(directions.slice(index - 2, index + 1)).size).toBeGreaterThan(1)
  })

  it('creates one correct choice, prefers same-type distractors, and never duplicates displayed text', () => {
    const result = createMultipleChoiceOptions(entries[0], entries, 'english-to-greek', alwaysLow)
    expect(result.status).toBe('available')
    if (result.status !== 'available') return
    expect(result.choices.filter((choice) => choice.isCorrect)).toHaveLength(1)
    expect(result.choices.map((choice) => choice.text)).toEqual(expect.arrayContaining(['Ελληνικά two', 'Ελληνικά three']))
    expect(new Set(result.choices.map((choice) => choice.text)).size).toBe(3)
  })

  it('reports unavailable choices when fewer than two distinct wrong answers exist', () => {
    const result = createMultipleChoiceOptions(entries[0], [entries[0], entry('copy', 'noun', 'different prompt', 'Ελληνικά one')], 'english-to-greek', alwaysLow)
    expect(result).toEqual({ status: 'unavailable', reason: 'insufficient-distinct-options' })
    expect(createReviewSession({ eligibleEntries: [], challengeLevel: 'strict-answer', promptDirectionPreference: 'random' }).nextPrompt()).toEqual({ status: 'unavailable', reason: 'no-eligible-entries' })
  })

  it('does not show duplicate answers when duplicate translations cross word types', () => {
    const result = createMultipleChoiceOptions(entries[0], [entries[0], entry('same-noun', 'noun', 'same noun', 'ίδιο'), entry('same-verb', 'verb', 'same verb', 'ίδιο'), entry('other', 'verb', 'other', 'άλλο')], 'english-to-greek', alwaysLow)
    expect(result.status).toBe('available')
    if (result.status !== 'available') return
    expect(new Set(result.choices.map((choice) => choice.text)).size).toBe(3)
  })
})
