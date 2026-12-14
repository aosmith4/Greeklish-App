/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit untyped saved JSON on purpose */
import { describe, expect, it } from 'vitest'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'
import { createReviewSession, hydrateReviewSession, type ReviewPrompt, type ReviewSession, type ReviewSessionOptions } from './reviewEngine'

const entry = (id: string, pos: PartOfSpeech): VocabularyEntry => testEntry(id, { pos })
const pool = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => entry(id, index % 2 ? 'verb' : 'noun'))

/** A random source whose position can be read, so a test can resume it at the same place. */
function countingRandom(start = 0) {
  let position = start
  const random = () => { position += 1; return ((position * 0.6180339887) % 1) }
  return { random, position: () => position }
}

const options = (overrides: Partial<ReviewSessionOptions> = {}): ReviewSessionOptions => ({
  eligibleEntries: pool, challengeLevel: 'multiple-choice', promptDirectionPreference: 'random', ...overrides,
})
const next = (session: ReviewSession): ReviewPrompt => {
  const result = session.nextPrompt()
  if (result.status !== 'ready') throw new Error('Expected a prompt')
  return result.prompt
}
const roundTrip = <T,>(value: T): unknown => JSON.parse(JSON.stringify(value))

/** Answers every prompt: odd attempts are missed so that reintroductions occur. */
function advance(session: ReviewSession, count: number): ReviewPrompt[] {
  const prompts: ReviewPrompt[] = []
  for (let index = 0; index < count; index += 1) {
    const prompt = next(session)
    session.recordAnswer(prompt, prompt.attempt % 2 ? 'incorrect' : 'correct')
    prompts.push(prompt)
  }
  return prompts
}

describe('review session snapshot and hydration', () => {
  it('restores an unanswered prompt exactly, including multiple-choice order', () => {
    const source = countingRandom()
    const session = createReviewSession({ ...options(), random: source.random })
    advance(session, 5)
    const shown = next(session)
    const restored = hydrateReviewSession({ ...options(), random: countingRandom(source.position()).random }, roundTrip(session.snapshot()))

    expect(restored?.currentPrompt).toEqual(shown)
    expect(restored?.currentPrompt?.multipleChoice).toEqual(shown.multipleChoice)
    expect(restored?.currentPromptRecorded).toBe(false)
    expect(restored?.session.snapshot()).toEqual(session.snapshot())
  })

  it('does not draw random values while it restores', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    advance(session, 3)
    let draws = 0
    const counted = () => { draws += 1; return 0.5 }
    hydrateReviewSession({ ...options(), random: counted }, roundTrip(session.snapshot()))
    expect(draws).toBe(0)
  })

  it('continues with the same prompts as the original session', () => {
    const source = countingRandom()
    const original = createReviewSession({ ...options(), random: source.random })
    advance(original, 9)
    const restored = hydrateReviewSession({ ...options(), random: countingRandom(source.position()).random }, roundTrip(original.snapshot()))!.session

    // Both sessions are at the same state. Both must now produce equal prompts, including misses.
    expect(advance(restored, 25)).toEqual(advance(original, 25))
    expect(restored.snapshot()).toEqual(original.snapshot())
  })

  it('keeps pending reintroductions and miss streaks', () => {
    const session = createReviewSession({ ...options({ challengeLevel: 'strict-answer' }), random: countingRandom().random })
    const first = next(session)
    session.recordAnswer(first, 'incorrect')
    const restored = hydrateReviewSession(options({ challengeLevel: 'strict-answer' }), roundTrip(session.snapshot()))!

    expect(restored.session.getQueueState().pendingReintroductions).toEqual(session.getQueueState().pendingReintroductions)
    expect(restored.session.getQueueState().pendingReintroductions).toHaveLength(1)
    expect(restored.currentPromptRecorded).toBe(true)
  })

  it('does not record an answered prompt again after restoration', () => {
    const session = createReviewSession({ ...options({ challengeLevel: 'strict-answer' }), random: countingRandom().random })
    const shown = next(session)
    session.recordAnswer(shown, 'incorrect')
    const restored = hydrateReviewSession(options({ challengeLevel: 'strict-answer' }), roundTrip(session.snapshot()))!

    expect(restored.session.recordAnswer(restored.currentPrompt!, 'incorrect')).toEqual({ status: 'ignored', reason: 'already-recorded' })
    expect(restored.session.getQueueState().pendingReintroductions).toHaveLength(1)
  })

  it('accepts an answer for a restored unanswered prompt', () => {
    const session = createReviewSession({ ...options({ challengeLevel: 'strict-answer' }), random: countingRandom().random })
    next(session)
    const restored = hydrateReviewSession(options({ challengeLevel: 'strict-answer' }), roundTrip(session.snapshot()))!

    expect(restored.session.recordAnswer(restored.currentPrompt!, 'incorrect')).toEqual({ status: 'recorded' })
    expect(restored.session.getQueueState().pendingReintroductions).toHaveLength(1)
  })

  it('restores a session that has not shown a prompt yet', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    const restored = hydrateReviewSession(options(), roundTrip(session.snapshot()))
    expect(restored?.currentPrompt).toBeUndefined()
    expect(restored?.session.snapshot()).toEqual(session.snapshot())
  })

  it('stores the cycle as positions in the eligible entries, not as entry IDs', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    next(session)
    const snapshot = session.snapshot()
    expect(snapshot.version).toBe(4)
    expect([...snapshot.normalCycle].sort()).toEqual([0, 1, 2, 3, 4, 5])
    expect(JSON.stringify(snapshot)).not.toContain('normalCycleIds')
  })

  it('still restores a review saved before the update (version 2, cycle as entry IDs)', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    advance(session, 3)
    next(session)
    const { normalCycle, ...rest } = roundTrip(session.snapshot()) as Record<string, any>
    const legacy = { ...rest, version: 2, normalCycleIds: normalCycle.map((position: number) => pool[position].id) }
    const restored = hydrateReviewSession(options(), legacy)
    expect(restored?.session.snapshot()).toEqual(session.snapshot())
  })

  it('restores a review saved before activities existed (version 3) as recall', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    advance(session, 3)
    next(session)
    const { activity, ...rest } = roundTrip(session.snapshot()) as Record<string, any>
    expect(activity).toBe('recall')
    const restored = hydrateReviewSession(options(), { ...rest, version: 3 })
    expect(restored?.session.snapshot()).toEqual(session.snapshot())
    expect(hydrateReviewSession(options({ activity: 'articles' }), { ...rest, version: 3 })).toBeUndefined()
  })

  it('rejects a snapshot saved for another activity', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    next(session)
    expect(hydrateReviewSession(options({ activity: 'articles' }), roundTrip(session.snapshot()))).toBeUndefined()
  })

  describe('Articles', () => {
    const noun = (id: string, greek: string, features: VocabularyEntry['features']) => testEntry(id, { wordId: id.split(':')[0], greek, pos: 'noun', features, isDictionaryForm: false })
    const articlePool = [
      noun('gata:nom.sg.f', 'γάτα', { case: 'nom', number: 'sg', gender: 'f' }),
      noun('gata:gen.sg.f', 'γάτας', { case: 'gen', number: 'sg', gender: 'f' }),
      noun('filos:acc.pl.m', 'φίλους', { case: 'acc', number: 'pl', gender: 'm' }),
      noun('filos:gen.pl.m', 'φίλων', { case: 'gen', number: 'pl', gender: 'm' }),
    ]
    const sameSpelling = noun('gata:acc.sg.f', 'γάτα', { case: 'acc', number: 'sg', gender: 'f' })
    const articleOptions = (): ReviewSessionOptions => ({
      eligibleEntries: articlePool, challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', activity: 'articles',
      wordForms: (wordId) => [...articlePool, sameSpelling].filter((entry) => entry.wordId === wordId),
    })

    it('builds tap prompts with fixed rows and every fitting article', () => {
      const session = createReviewSession({ ...articleOptions(), random: countingRandom().random })
      const prompts = Array.from({ length: 4 }, () => next(session))
      const gata = prompts.find((prompt) => prompt.entry.id === 'gata:nom.sg.f')!
      expect(gata).toMatchObject({ activity: 'articles', promptText: 'γάτα', acceptedAnswers: ['η', 'την'], challengeLevel: 'multiple-choice', hintRequired: false })
      expect(gata.multipleChoice).toBeUndefined()
      expect(gata.hint).toBeUndefined()
      expect(gata.answerRows!.flatMap((row) => row.buttons)).toHaveLength(12)
      expect(prompts.every((prompt) => prompt.direction === 'english-to-greek')).toBe(true)
    })

    it('restores an Articles prompt exactly and saves the activity', () => {
      const source = countingRandom()
      const session = createReviewSession({ ...articleOptions(), random: source.random })
      advance(session, 5)
      const shown = next(session)
      const snapshot = roundTrip(session.snapshot()) as Record<string, any>
      expect(snapshot.activity).toBe('articles')
      const restored = hydrateReviewSession({ ...articleOptions(), random: countingRandom(source.position()).random }, snapshot)
      expect(restored?.currentPrompt).toEqual(shown)
      expect(restored?.session.snapshot()).toEqual(session.snapshot())
      expect(hydrateReviewSession(options({ eligibleEntries: articlePool }), snapshot)).toBeUndefined()
    })

    it('rejects a saved Articles prompt that disagrees with its entry', () => {
      const session = createReviewSession({ ...articleOptions(), random: countingRandom().random })
      next(session)
      for (const mutate of [(s: any) => { s.currentPrompt.expectedAnswer = 'το' }, (s: any) => { s.currentPrompt.challengeLevel = 'loose-answer' }, (s: any) => { s.currentPrompt.multipleChoice = { status: 'unavailable', reason: 'insufficient-distinct-options' } }]) {
        const snapshot = roundTrip(session.snapshot()) as Record<string, any>
        mutate(snapshot)
        expect(hydrateReviewSession(articleOptions(), snapshot)).toBeUndefined()
      }
    })
  })

  it('stores a compact direction history that does not grow with the session', () => {
    const session = createReviewSession({ ...options(), random: countingRandom().random })
    advance(session, 60)
    expect(session.snapshot().directions.recent.length).toBeLessThanOrEqual(2)
    expect(JSON.stringify(session.snapshot()).length).toBeLessThan(2500)
  })

  describe('rejects invalid data', () => {
    const valid = () => {
      const session = createReviewSession({ ...options(), random: countingRandom().random })
      advance(session, 4)
      next(session)
      return roundTrip(session.snapshot()) as Record<string, any>
    }
    const mutations: Record<string, (snapshot: Record<string, any>) => void> = {
      'an unknown version': (s) => { s.version = 99 },
      'a negative cycle': (s) => { s.cycle = -1 },
      'a fractional attempt count': (s) => { s.attempts = 1.5 },
      'a position beyond the cycle': (s) => { s.normalPosition = 99 },
      'a cycle with a missing entry': (s) => { s.normalCycle.pop() },
      'a cycle with a duplicate entry': (s) => { s.normalCycle[0] = s.normalCycle[1] },
      'a cycle with an unknown entry': (s) => { s.normalCycle[0] = pool.length },
      'a cycle position that is not a whole number': (s) => { s.normalCycle[0] = 0.5 },
      'a cycle of entry IDs under the new version': (s) => { s.normalCycle = pool.map((e) => e.id) },
      'an unknown pending entry': (s) => { s.pending = [{ entryId: 'gone', dueAttempt: 3, missStreak: 1 }] },
      'a pending streak of zero': (s) => { s.pending = [{ entryId: 'a', dueAttempt: 3, missStreak: 0 }] },
      'a duplicate miss streak': (s) => { s.missStreaks = [{ entryId: 'a', streak: 1 }, { entryId: 'a', streak: 2 }] },
      'direction counts that do not match the attempts': (s) => { s.directions.englishToGreek += 1 },
      'a wrong recorded flag': (s) => { s.currentPromptRecorded = 'yes' },
      'an attempt that is not the latest': (s) => { s.currentPrompt.attempt -= 1 },
      'an unknown prompt entry': (s) => { s.currentPrompt.entryId = 'gone' },
      'a wrong expected answer': (s) => { s.currentPrompt.expectedAnswer = 'wrong' },
      'a wrong challenge level': (s) => { s.currentPrompt.challengeLevel = 'strict-answer' },
      'duplicate choices': (s) => { s.currentPrompt.multipleChoice.choices[1].text = s.currentPrompt.multipleChoice.choices[0].text },
      'two correct choices': (s) => { s.currentPrompt.multipleChoice.choices.forEach((c: any) => { c.isCorrect = true }) },
      'a missing prompt for a started session': (s) => { delete s.currentPrompt },
      'a non-object value': () => undefined,
    }
    for (const [name, mutate] of Object.entries(mutations)) {
      it(`rejects ${name}`, () => {
        const snapshot = valid()
        mutate(snapshot)
        const input = name === 'a non-object value' ? 'garbage' : snapshot
        expect(hydrateReviewSession(options(), input)).toBeUndefined()
      })
    }

    it('rejects null, arrays, and numbers', () => {
      for (const value of [null, [], 7, undefined]) expect(hydrateReviewSession(options(), value)).toBeUndefined()
    })

    it('rejects a snapshot when the eligible entries changed', () => {
      expect(hydrateReviewSession(options({ eligibleEntries: pool.slice(1) }), valid())).toBeUndefined()
      expect(hydrateReviewSession(options({ eligibleEntries: [...pool, entry('g', 'noun')] }), valid())).toBeUndefined()
    })

    it('rejects a snapshot when the challenge level or fixed direction changed', () => {
      expect(hydrateReviewSession(options({ challengeLevel: 'loose-answer' }), valid())).toBeUndefined()
      const fixed = createReviewSession({ ...options({ promptDirectionPreference: 'english-to-greek' }), random: countingRandom().random })
      next(fixed)
      expect(hydrateReviewSession(options({ promptDirectionPreference: 'greek-to-english' }), roundTrip(fixed.snapshot()))).toBeUndefined()
    })
  })
})
