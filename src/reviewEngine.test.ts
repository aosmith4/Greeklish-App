import { describe, expect, it } from 'vitest'
import type { VocabularyEntry } from './vocabulary'
import { createMultipleChoiceOptions, createReviewPrompt, createReviewRotation, createReviewSession } from './reviewEngine'

const entry = (id: string, Type: string, english = `English ${id}`, greek = `Ελληνικά ${id}`): VocabularyEntry => ({
  id, Type, English_Form: english, Greek_Form: greek,
  English_Lemma: english, Greek_Lemma: greek, Category: '', Form_Label: '', Article: '', Pronoun: '', Chapter: '1',
})

const entries = [entry('one', 'noun'), entry('two', 'noun'), entry('three', 'noun'), entry('four', 'verb')]
const alwaysLow = () => 0
const prompt = (session: ReturnType<typeof createReviewSession>) => {
  const next = session.nextPrompt()
  if (next.status !== 'ready') throw new Error('Expected a review prompt')
  return next.prompt
}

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

  it('presents every eligible entry exactly once in a normal cycle', () => {
    const pool = Array.from({ length: 7 }, (_, index) => entry(String(index), 'noun'))
    const session = createReviewSession({ eligibleEntries: pool, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })

    const firstCycle = Array.from({ length: pool.length }, () => prompt(session))
    expect(firstCycle.map((item) => item.entry.id)).toHaveLength(pool.length)
    expect(new Set(firstCycle.map((item) => item.entry.id))).toEqual(new Set(pool.map((item) => item.id)))
    expect(firstCycle.every((item) => item.source === 'normal-cycle' && item.cycle === 1)).toBe(true)
  })

  it('begins a new normal cycle after the current normal cycle is exhausted', () => {
    const pool = Array.from({ length: 3 }, (_, index) => entry(String(index), 'noun'))
    const session = createReviewSession({ eligibleEntries: pool, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })

    const firstCycle = Array.from({ length: 3 }, () => prompt(session))
    const firstOfNextCycle = prompt(session)
    expect(firstOfNextCycle).toMatchObject({ source: 'normal-cycle', cycle: 2 })
    expect(firstCycle.map((item) => item.entry.id)).toContain(firstOfNextCycle.entry.id)
  })

  it('returns an initially missed entry after four to six intervening prompts when the pool is large enough', () => {
    const pool = Array.from({ length: 10 }, (_, index) => entry(String(index), 'noun'))
    const session = createReviewSession({ eligibleEntries: pool, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })
    const missed = prompt(session)
    expect(session.recordAnswer(missed, 'incorrect')).toEqual({ status: 'recorded' })

    const following = Array.from({ length: 7 }, () => prompt(session))
    const returnedAt = following.findIndex((item) => item.entry.id === missed.entry.id)
    expect(returnedAt).toBeGreaterThanOrEqual(4)
    expect(returnedAt).toBeLessThanOrEqual(6)
    expect(following[returnedAt].source).toBe('reintroduced')
  })

  it('shortens the reintroduction delay for consecutive misses', () => {
    const pool = Array.from({ length: 12 }, (_, index) => entry(String(index), 'noun'))
    const session = createReviewSession({ eligibleEntries: pool, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })
    const firstMiss = prompt(session)
    session.recordAnswer(firstMiss, 'incorrect')
    const firstState = session.getQueueState()
    const firstDueAttempt = firstState.pendingReintroductions[0].dueAttempt

    let retry = prompt(session)
    while (retry.entry.id !== firstMiss.entry.id) retry = prompt(session)
    session.recordAnswer(retry, 'incorrect')
    const secondDueAttempt = session.getQueueState().pendingReintroductions[0].dueAttempt

    expect(secondDueAttempt - retry.attempt).toBeLessThan(firstDueAttempt - firstMiss.attempt)
  })

  it('inserts repeats without starving normal entries', () => {
    const pool = Array.from({ length: 9 }, (_, index) => entry(String(index), 'noun'))
    const session = createReviewSession({ eligibleEntries: pool, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })
    const missed = prompt(session)
    session.recordAnswer(missed, 'incorrect')

    const displayed = Array.from({ length: 7 }, () => prompt(session))
    const repeatIndex = displayed.findIndex((item) => item.source === 'reintroduced')
    expect(repeatIndex).toBeGreaterThanOrEqual(0)
    expect(displayed[repeatIndex + 1]).toMatchObject({ source: 'normal-cycle' })
    expect(new Set(displayed.filter((item) => item.source === 'normal-cycle').map((item) => item.entry.id)).size).toBeGreaterThan(1)
  })

  it('keeps one-entry and small-pool queues finite and valid', () => {
    const singleton = createReviewSession({ eligibleEntries: [entries[0]], challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })
    const only = prompt(singleton)
    singleton.recordAnswer(only, 'incorrect')
    expect(prompt(singleton)).toMatchObject({ entry: entries[0], source: 'reintroduced' })

    const pair = createReviewSession({ eligibleEntries: entries.slice(0, 2), challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek', random: alwaysLow })
    const pairMiss = prompt(pair)
    pair.recordAnswer(pairMiss, 'incorrect')
    const attempts = Array.from({ length: 30 }, () => prompt(pair))
    expect(attempts.every((item) => [entries[0].id, entries[1].id].includes(item.entry.id))).toBe(true)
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
