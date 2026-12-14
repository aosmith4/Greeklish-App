import { describe, expect, test } from 'vitest'
import { progressFromAttempts, type AttemptRecord, type ChallengeLevel } from './localState'
import { MIN_ANSWERS_FOR_PERCENT, computeStatistics, formatAccuracy, roundedPercent, type EntryLookup } from './statistics'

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
    const stats = computeStatistics({ progress: progressFromAttempts(records), lookup })
    expect(stats.overall).toMatchObject({ answered: 4, correct: 3 })
  })

  test('groups by chapter, word type and challenge level', () => {
    const records = [rec('a', true, 'loose-answer'), rec('b', false, 'loose-answer'), rec('c', true, 'strict-answer')]
    const stats = computeStatistics({ progress: progressFromAttempts(records), lookup })
    expect(stats.chapters.map(g => [g.key, g.correct, g.answered])).toEqual([['One', 1, 2], ['Two', 1, 1]])
    expect(stats.wordTypes.map(g => [g.key, g.correct, g.answered])).toEqual([['noun', 2, 2], ['verb', 0, 1]])
    expect(stats.challengeLevels.map(g => [g.key, g.correct, g.answered])).toEqual([['multiple-choice', 0, 0], ['loose-answer', 1, 2], ['strict-answer', 1, 1]])
  })

  test('one entry practised at two levels counts in each level', () => {
    const stats = computeStatistics({ progress: progressFromAttempts([rec('a', true, 'multiple-choice'), rec('a', false, 'strict-answer'), rec('a', true, 'strict-answer')]), lookup })
    const byKey = Object.fromEntries(stats.challengeLevels.map(g => [g.key, g]))
    expect(byKey['multiple-choice']).toMatchObject({ answered: 1, correct: 1 })
    expect(byKey['strict-answer']).toMatchObject({ answered: 2, correct: 1 })
    expect(stats.overall.answered).toBe(3)
  })

  test('groups by direction, and always lists both directions', () => {
    const records = [rec('a', true), rec('a', false, 'multiple-choice', 'normal-cycle', 'greek-to-english'), rec('b', true, 'strict-answer', 'normal-cycle', 'greek-to-english')]
    const stats = computeStatistics({ progress: progressFromAttempts(records), lookup })
    expect(stats.directions.map(g => [g.key, g.correct, g.answered])).toEqual([['english-to-greek', 1, 1], ['greek-to-english', 1, 2]])
    expect(computeStatistics({ progress: progressFromAttempts([]), lookup }).directions.map(g => g.answered)).toEqual([0, 0])
  })

  test('records for entries missing from the vocabulary are excluded everywhere', () => {
    const stats = computeStatistics({ progress: progressFromAttempts([rec('a', true), rec('gone', true), rec('gone', false, 'strict-answer')]), lookup })
    expect(stats.overall.answered).toBe(1)
    expect(stats.challengeLevels.find(g => g.key === 'strict-answer')!.answered).toBe(0)
    expect(stats.chapters).toHaveLength(1)
  })

  test('uses the supplied order for chapters and word types, listing only groups with answers', () => {
    const stats = computeStatistics({ progress: progressFromAttempts([rec('c', true), rec('a', true)]), lookup, chapterOrder: ['One', 'Two', 'Three'], wordTypeOrder: ['verb', 'noun'] })
    expect(stats.chapters.map(g => g.key)).toEqual(['One', 'Two'])
    expect(stats.wordTypes.map(g => g.key)).toEqual(['noun'])
  })

  test('empty progress gives zero counts and all three levels', () => {
    const stats = computeStatistics({ progress: progressFromAttempts([]), lookup })
    expect(stats.overall).toMatchObject({ answered: 0, percent: undefined })
    expect(stats.chapters).toEqual([])
    expect(stats.challengeLevels).toHaveLength(3)
  })

  test('9 answers are insufficient and 10 show a percentage', () => {
    expect(MIN_ANSWERS_FOR_PERCENT).toBe(10)
    const nine = computeStatistics({ progress: progressFromAttempts(many('a', 5, 4)), lookup }).overall
    expect(nine.percent).toBeUndefined()
    expect(formatAccuracy(nine)).toBe('Insufficient data (9 answered)')
    const ten = computeStatistics({ progress: progressFromAttempts(many('a', 5, 5)), lookup }).overall
    expect(ten.percent).toBe(50)
    expect(formatAccuracy(ten)).toBe('50% (5 of 10)')
  })

  test('formats counts and empty levels', () => {
    const stats = computeStatistics({ progress: progressFromAttempts(many('a', 14, 4)), lookup })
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
    ]
    const stats = computeStatistics({ progress: progressFromAttempts(records), lookup })
    expect(stats.overall).toMatchObject({ answered: 8, correct: 5 })
    expect(stats.activities.map(g => [g.key, g.correct, g.answered])).toEqual([['recall', 1, 2], ['articles', 1, 2], ['forms', 1, 1], ['name', 0, 0], ['spelling', 1, 1], ['accent', 0, 1], ['agreement', 1, 1]])
    expect(stats.challengeLevels.map(g => [g.key, g.correct, g.answered])).toEqual([['multiple-choice', 0, 0], ['loose-answer', 1, 2], ['strict-answer', 0, 0]])
    expect(stats.directions.reduce((sum, g) => sum + g.answered, 0)).toBe(2)
    expect(stats.chapters.map(g => [g.key, g.answered])).toEqual([['One', 6], ['Two', 2]])
  })
})
