import { describe, expect, test } from 'vitest'
import type { AttemptRecord, ChallengeLevel } from './localState'
import { progressFrom } from './test/progress'
import { MIN_ANSWERS_FOR_PERCENT, computeStatistics, formatAccuracy, formatShortAccuracy, roundedPercent, type EntryLookup } from './statistics'

const meta: Record<string, { chapter: string; wordType: string }> = {
  a: { chapter: 'One', wordType: 'noun' },
  b: { chapter: 'One', wordType: 'verb' },
  c: { chapter: 'Two', wordType: 'noun' },
}
const lookup: EntryLookup = id => meta[id]
let n = 0
const rec = (entryId: string, correct: boolean, challengeLevel: ChallengeLevel = 'multiple-choice', source: AttemptRecord['source'] = 'normal-cycle', direction: AttemptRecord['direction'] = 'english-to-greek'): AttemptRecord => {
  n += 1
  return { attemptId: `s:${n}`, sessionId: 's', entryId, recordedAt: '2026-01-01T00:00:00.000Z', correct, challengeLevel, direction, source }
}
const many = (entryId: string, correct: number, wrong: number, level: ChallengeLevel = 'multiple-choice') =>
  [...Array(correct).fill(true), ...Array(wrong).fill(false)].map(c => rec(entryId, c, level))

describe('computeStatistics', () => {
  test('overall accuracy is correct / submitted prompts, including reintroduced ones', () => {
    const records = [rec('a', true), rec('a', false), rec('b', true, 'multiple-choice', 'reintroduced'), rec('c', true)]
    const stats = computeStatistics({ progress: progressFrom(records), lookup })
    expect(stats.overall).toMatchObject({ answered: 4, correct: 3 })
  })

  test('groups by chapter, word type and challenge level', () => {
    const records = [rec('a', true, 'loose-answer'), rec('b', false, 'loose-answer'), rec('c', true, 'strict-answer')]
    const stats = computeStatistics({ progress: progressFrom(records), lookup })
    expect(stats.chapters.map(g => [g.key, g.correct, g.answered])).toEqual([['One', 1, 2], ['Two', 1, 1]])
    expect(stats.wordTypes.map(g => [g.key, g.correct, g.answered])).toEqual([['noun', 2, 2], ['verb', 0, 1]])
    expect(stats.challengeLevels.map(g => [g.key, g.correct, g.answered])).toEqual([['multiple-choice', 0, 0], ['loose-answer', 1, 2], ['strict-answer', 1, 1]])
  })

  test('one entry practised at two levels counts in each level', () => {
    const stats = computeStatistics({ progress: progressFrom([rec('a', true, 'multiple-choice'), rec('a', false, 'strict-answer'), rec('a', true, 'strict-answer')]), lookup })
    const byKey = Object.fromEntries(stats.challengeLevels.map(g => [g.key, g]))
    expect(byKey['multiple-choice']).toMatchObject({ answered: 1, correct: 1 })
    expect(byKey['strict-answer']).toMatchObject({ answered: 2, correct: 1 })
    expect(stats.overall.answered).toBe(3)
  })

  test('groups by direction, and always lists both directions', () => {
    const records = [rec('a', true), rec('a', false, 'multiple-choice', 'normal-cycle', 'greek-to-english'), rec('b', true, 'strict-answer', 'normal-cycle', 'greek-to-english')]
    const stats = computeStatistics({ progress: progressFrom(records), lookup })
    expect(stats.directions.map(g => [g.key, g.correct, g.answered])).toEqual([['english-to-greek', 1, 1], ['greek-to-english', 1, 2]])
    expect(computeStatistics({ progress: progressFrom([]), lookup }).directions.map(g => g.answered)).toEqual([0, 0])
  })

  test('records for entries missing from the vocabulary are excluded everywhere', () => {
    const stats = computeStatistics({ progress: progressFrom([rec('a', true), rec('gone', true), rec('gone', false, 'strict-answer')]), lookup })
    expect(stats.overall.answered).toBe(1)
    expect(stats.challengeLevels.find(g => g.key === 'strict-answer')!.answered).toBe(0)
    expect(stats.chapters).toHaveLength(1)
  })

  test('uses the supplied order for chapters and word types, listing only groups with answers', () => {
    const stats = computeStatistics({ progress: progressFrom([rec('c', true), rec('a', true)]), lookup, chapterOrder: ['One', 'Two', 'Three'], wordTypeOrder: ['verb', 'noun'] })
    expect(stats.chapters.map(g => g.key)).toEqual(['One', 'Two'])
    expect(stats.wordTypes.map(g => g.key)).toEqual(['noun'])
  })

  test('empty progress gives zero counts and all three levels', () => {
    const stats = computeStatistics({ progress: progressFrom([]), lookup })
    expect(stats.overall).toMatchObject({ answered: 0, percent: undefined })
    expect(stats.chapters).toEqual([])
    expect(stats.challengeLevels).toHaveLength(3)
  })

  test('9 answers are insufficient and 10 show a percentage', () => {
    expect(MIN_ANSWERS_FOR_PERCENT).toBe(10)
    const nine = computeStatistics({ progress: progressFrom(many('a', 5, 4)), lookup }).overall
    expect(nine.percent).toBeUndefined()
    expect(formatAccuracy(nine)).toBe('Insufficient data (9 answered)')
    const ten = computeStatistics({ progress: progressFrom(many('a', 5, 5)), lookup }).overall
    expect(ten.percent).toBe(50)
    expect(formatAccuracy(ten)).toBe('50% (5 of 10)')
  })

  test('formats counts and empty levels', () => {
    const stats = computeStatistics({ progress: progressFrom(many('a', 14, 4)), lookup })
    expect(formatAccuracy(stats.overall)).toBe('78% (14 of 18)')
    expect(formatAccuracy(stats.challengeLevels[1])).toBe('No answers yet')
  })
})

describe('roundedPercent', () => {
  test('rounds half up', () => {
    expect(roundedPercent(5, 8)).toBe(63) // 62.5
    expect(roundedPercent(1, 8)).toBe(13) // 12.5
    expect(roundedPercent(7, 8)).toBe(88) // 87.5
    expect(roundedPercent(1, 3)).toBe(33)
    expect(roundedPercent(2, 3)).toBe(67)
    expect(roundedPercent(0, 5)).toBe(0)
    expect(roundedPercent(5, 5)).toBe(100)
  })
})

describe('activities', () => {
  test('every activity is listed; challenge level and direction count Meaning only', () => {
    const records: AttemptRecord[] = [
      rec('a', true, 'loose-answer'), rec('a', false, 'loose-answer'), { ...rec('a', true), activity: 'articles' }, { ...rec('c', false), activity: 'articles' },
      { ...rec('a', true, 'strict-answer'), activity: 'forms' }, { ...rec('c', true), activity: 'spelling' },
      { ...rec('b', false), activity: 'accent' }, { ...rec('a', true, 'loose-answer'), activity: 'agreement' },
      // Listening is answered in English, but it is not Meaning: it counts in neither level nor direction.
      { ...rec('b', true, 'loose-answer', 'normal-cycle', 'greek-to-english'), activity: 'listening' },
    ]
    const stats = computeStatistics({ progress: progressFrom(records), lookup })
    expect(stats.overall).toMatchObject({ answered: 9, correct: 6 })
    expect(stats.activities.map(g => [g.key, g.correct, g.answered])).toEqual([['recall', 1, 2], ['articles', 1, 2], ['forms', 1, 1], ['name', 0, 0], ['spelling', 1, 1], ['accent', 0, 1], ['agreement', 1, 1], ['listening', 1, 1]])
    expect(stats.challengeLevels.map(g => [g.key, g.correct, g.answered])).toEqual([['multiple-choice', 0, 0], ['loose-answer', 1, 2], ['strict-answer', 0, 0]])
    expect(stats.directions.reduce((sum, g) => sum + g.answered, 0)).toBe(2)
    expect(stats.chapters.map(g => [g.key, g.answered])).toEqual([['One', 7], ['Two', 2]])
  })
})

describe('the per-word rollup', () => {
  const words: Record<string, { chapter: string; wordType: string; wordId: string }> = {
    'filos:nom.sg': { chapter: 'One', wordType: 'noun', wordId: 'filos' },
    'filos:acc.pl': { chapter: 'One', wordType: 'noun', wordId: 'filos' },
    'grafo:1sg': { chapter: 'One', wordType: 'verb', wordId: 'grafo' },
    'kalos:m': { chapter: 'Two', wordType: 'adjective', wordId: 'kalos' },
  }
  const inActivity = (entryId: string, correct: boolean, activity: AttemptRecord['activity']): AttemptRecord => ({ ...rec(entryId, correct), ...(activity ? { activity } : {}) })

  test('adds up every form of a word, per activity, so meaning and forms can be told apart', () => {
    const records = [
      ...many('filos:nom.sg', 9, 1),
      ...[true, false, false].map(c => inActivity('filos:acc.pl', c, 'forms')),
      inActivity('filos:acc.pl', true, undefined),
      inActivity('grafo:1sg', false, 'articles'),
    ]
    const stats = computeStatistics({ progress: progressFrom(records), lookup: id => words[id], wordOrder: ['grafo', 'filos', 'kalos'] })
    // In the vocabulary's order, words with answers only.
    expect(stats.words.map(word => word.wordId)).toEqual(['grafo', 'filos'])
    const filos = stats.words[1].activities
    expect(filos.map(g => [g.key, g.correct, g.answered, g.percent])).toEqual([['recall', 10, 11, 91], ['forms', 1, 3, undefined]])
    expect(filos.map(formatShortAccuracy)).toEqual(['91%', '1 of 3'])
  })

  test('forms without a word ID are counted everywhere else, but not by word', () => {
    const stats = computeStatistics({ progress: progressFrom([rec('a', true)]), lookup })
    expect(stats.words).toEqual([])
    expect(stats.overall.answered).toBe(1)
  })
})
