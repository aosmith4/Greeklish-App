import { describe, expect, it } from 'vitest'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'
import { createMultipleChoiceOptions, createReviewPrompt, createReviewRotation, createReviewSession } from './reviewEngine'

const entry = (id: string, pos: PartOfSpeech, english = `English ${id}`, greek = `Ελληνικά ${id}`): VocabularyEntry => testEntry(id, { pos, english, greek })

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

describe('forms, hints and accepted answers', () => {
  const form = (id: string, greek: string, english: string, features: VocabularyEntry['features'], overrides: Partial<VocabularyEntry> = {}) =>
    testEntry(`filos:${id}`, { wordId: 'filos', wordGreek: 'φίλος', wordEnglish: 'friend', pos: 'noun', greek, english, features, isDictionaryForm: id === 'nom.sg.m', ...overrides })
  const nomSg = form('nom.sg.m', 'φίλος', 'friend', { case: 'nom', number: 'sg', gender: 'm' })
  const accSg = form('acc.sg.m', 'φίλο', 'friend', { case: 'acc', number: 'sg', gender: 'm' })
  const genPl = form('gen.pl.m', 'φίλων', 'of the friends', { case: 'gen', number: 'pl', gender: 'm' })
  const nomPl = form('nom.pl.m', 'φίλοι', 'friends', { case: 'nom', number: 'pl', gender: 'm' })
  const vocPl = form('voc.pl.m', 'φίλοι', 'friends!', { case: 'voc', number: 'pl', gender: 'm' })
  const forms = [nomSg, accSg, genPl, nomPl, vocPl]

  it('gives no hint to an unambiguous dictionary form', () => {
    const prompt = createReviewPrompt(nomSg, [nomSg], 'loose-answer', 'english-to-greek')
    expect(prompt.hint).toBeUndefined()
    expect(prompt.hintRequired).toBe(false)
  })

  it('requires the hint when another eligible form has the same prompt and a different answer', () => {
    const prompt = createReviewPrompt(accSg, forms, 'loose-answer', 'english-to-greek')
    expect(prompt).toMatchObject({ promptText: 'friend', expectedAnswer: 'φίλο', hint: 'acc. sg.', hintRequired: true })
    expect(createReviewPrompt(nomSg, forms, 'loose-answer', 'english-to-greek')).toMatchObject({ hint: 'nom. sg.', hintRequired: true })
  })

  it('offers an optional hint for a non-dictionary form that is not ambiguous', () => {
    expect(createReviewPrompt(genPl, forms, 'loose-answer', 'english-to-greek')).toMatchObject({ hint: 'gen. pl.', hintRequired: false })
  })

  it('does not require a hint when the other forms share the answer after loose normalization', () => {
    // φίλοι means "friends" and "friends!"; both answers are the same once punctuation is ignored.
    expect(createReviewPrompt(nomPl, forms, 'loose-answer', 'greek-to-english').hintRequired).toBe(false)
  })

  it('adds the English note to English prompts', () => {
    expect(createReviewPrompt(testEntry('fili', { english: 'friend', englishNote: 'female' }), [], 'loose-answer', 'english-to-greek').promptText).toBe('friend (female)')
  })

  it('accepts Greek alternatives and each part of a "/" English answer', () => {
    const eiste = testEntry('eimai:2pl', { greek: 'είσαστε', alt: ['είστε'], english: 'you are' })
    expect(createReviewPrompt(eiste, [], 'loose-answer', 'english-to-greek').acceptedAnswers).toEqual(['είσαστε', 'είστε'])
    const aftos = testEntry('aftos', { greek: 'αυτός', english: 'he / this' })
    expect(createReviewPrompt(aftos, [], 'loose-answer', 'greek-to-english').acceptedAnswers).toEqual(['he / this', 'he', 'this'])
  })

  it('accepts any part of an English answer and one subject of "he/she/it"', () => {
    const vlepei = testEntry('vlepo:present.3.sg', { greek: 'βλέπει', english: 'he/she/it watches', features: { tense: 'present', person: '3', number: 'sg' }, pos: 'verb', isDictionaryForm: false })
    expect(createReviewPrompt(vlepei, [], 'loose-answer', 'greek-to-english').acceptedAnswers).toEqual(expect.arrayContaining(['he watches', 'she watches', 'it watches']))
    const poli = testEntry('poli', { english: 'town, city' })
    const prompt = createReviewPrompt(poli, [], 'loose-answer', 'greek-to-english')
    expect(prompt.acceptedAnswers).toEqual(['town, city', 'town', 'city'])
    // Parts of the expected answer are not listed again in the feedback.
    expect(prompt.alsoAccepted).toEqual([])
  })

  it('shows the article on Greek noun prompts', () => {
    expect(createReviewPrompt(genPl, forms, 'loose-answer', 'greek-to-english').promptText).toBe('των φίλων')
    expect(createReviewPrompt(nomSg, forms, 'loose-answer', 'greek-to-english').promptText).toBe('ο φίλος')
    // The vocative has no article; English prompts never get one.
    expect(createReviewPrompt(vocPl, forms, 'loose-answer', 'greek-to-english').promptText).toBe('φίλοι')
    expect(createReviewPrompt(nomSg, forms, 'loose-answer', 'english-to-greek').promptText).toBe('friend')
  })

  it('tells apart a masculine and a feminine noun spelled alike by their article', () => {
    const actor = testEntry('ithopoios:nom.sg.m', { wordId: 'ithopoios', pos: 'noun', greek: 'ηθοποιός', english: 'actor', features: { case: 'nom', number: 'sg', gender: 'm' } })
    const actress = testEntry('ithopoios-f:nom.sg.f', { wordId: 'ithopoios-f', pos: 'noun', greek: 'ηθοποιός', english: 'actress', features: { case: 'nom', number: 'sg', gender: 'f' } })
    expect(createReviewPrompt(actress, [actor, actress], 'loose-answer', 'greek-to-english')).toMatchObject({ promptText: 'η ηθοποιός', acceptedAnswers: ['actress'], hintRequired: false })
  })

  it('accepts another word with the same prompt, and never offers it as a wrong choice', () => {
    const os = testEntry('os', { greek: 'ως', english: 'until', pos: 'conjunction' })
    const mechri = testEntry('mechri', { greek: 'μέχρι', english: 'until', pos: 'preposition' })
    const others = ['a', 'b', 'c'].map((id) => testEntry(id, { pos: 'conjunction' }))
    const prompt = createReviewPrompt(os, [os, mechri, ...others], 'multiple-choice', 'english-to-greek')
    expect(prompt.acceptedAnswers).toEqual(['ως', 'μέχρι'])
    expect(prompt.alsoAccepted).toEqual(['μέχρι'])
    expect(prompt.hintRequired).toBe(false)
    for (let seed = 0; seed < 20; seed += 1) {
      const options = createMultipleChoiceOptions(os, [os, mechri, ...others], 'english-to-greek', () => (seed % 10) / 10, prompt.acceptedAnswers)
      expect(options.status === 'available' && options.choices.map((choice) => choice.text)).not.toContain('μέχρι')
    }
  })

  it('keeps forms of the same word apart: the hint tells them apart', () => {
    expect(createReviewPrompt(accSg, forms, 'loose-answer', 'english-to-greek').acceptedAnswers).toEqual(['φίλο'])
  })

  it('prefers other words with the same grammar as wrong options, so a choice tests the meaning', () => {
    const genitive = { case: 'gen', number: 'pl', gender: 'f' } as const
    const others = [
      testEntry('skylos:nom.sg.m', { wordId: 'skylos', pos: 'noun', greek: 'σκύλος', english: 'dog', features: { case: 'nom', number: 'sg', gender: 'm' } }),
      testEntry('bira:gen.pl.f', { wordId: 'bira', pos: 'noun', greek: 'μπιρών', english: 'of the beers', features: genitive }),
      testEntry('gata:gen.pl.f', { wordId: 'gata', pos: 'noun', greek: 'γατών', english: 'of the cats', features: genitive }),
    ]
    for (let seed = 0; seed < 10; seed += 1) {
      for (const direction of ['english-to-greek', 'greek-to-english'] as const) {
        const result = createMultipleChoiceOptions(genPl, [...forms, ...others], direction, () => seed / 10)
        if (result.status !== 'available') throw new Error('expected choices')
        const wrong = result.choices.filter((choice) => !choice.isCorrect).map((choice) => choice.text)
        expect(wrong.sort()).toEqual(direction === 'english-to-greek' ? ['γατών', 'μπιρών'] : ['of the beers', 'of the cats'])
      }
    }
  })

  it('counts an answer shared by two forms of another word under the form with the same grammar', () => {
    // "dogs" is the nom. and the acc. pl. of σκύλος; listed nom. first, it must still count as acc. pl.
    const noun = (word: string, id: string, greek: string, english: string, c: 'nom' | 'acc', n: 'sg' | 'pl') =>
      testEntry(`${word}:${id}`, { wordId: word, pos: 'noun', greek, english, features: { case: c, number: n, gender: 'm' } })
    const accPl = noun('filos', 'acc.pl.m', 'φίλους', 'friends (acc.)', 'acc', 'pl')
    const others = [
      noun('skylos', 'nom.sg.m', 'σκύλος', 'dog', 'nom', 'sg'), noun('skylos', 'nom.pl.m', 'σκύλοι', 'dogs', 'nom', 'pl'), noun('skylos', 'acc.pl.m', 'σκύλους', 'dogs', 'acc', 'pl'),
      noun('gatos', 'nom.sg.m', 'γάτος', 'cat', 'nom', 'sg'), noun('gatos', 'nom.pl.m', 'γάτοι', 'cats', 'nom', 'pl'), noun('gatos', 'acc.pl.m', 'γάτους', 'cats', 'acc', 'pl'),
    ]
    for (let seed = 0; seed < 10; seed += 1) {
      const result = createMultipleChoiceOptions(accPl, [accPl, ...others], 'greek-to-english', () => seed / 10)
      if (result.status !== 'available') throw new Error('expected choices')
      expect(result.choices.filter((choice) => !choice.isCorrect).map((choice) => choice.text).sort()).toEqual(['cats', 'dogs'])
    }
  })

  it('never offers a wrong choice that one of its parts would make correct', () => {
    // γνωρίζουν "they know / get to know" also reads "they know", the answer for ξέρουν.
    const verb = (word: string, greek: string, english: string) =>
      testEntry(`${word}:pres.3pl`, { wordId: word, pos: 'verb', greek, english, isDictionaryForm: false, features: { tense: 'present', person: '3', number: 'pl' } })
    const xeroun = verb('xero', 'ξέρουν', 'they know')
    const pool = [xeroun, verb('gnorizo', 'γνωρίζουν', 'they know / get to know'), verb('pairno', 'παίρνουν', 'they take'), verb('trogo', 'τρώνε', 'they eat')]
    for (let seed = 0; seed < 10; seed += 1) {
      const result = createMultipleChoiceOptions(xeroun, pool, 'greek-to-english', () => seed / 10)
      if (result.status !== 'available') throw new Error('expected choices')
      expect(result.choices.filter((choice) => !choice.isCorrect).map((choice) => choice.text).sort()).toEqual(['they eat', 'they take'])
    }
  })

  it('uses other forms of the same word only when nothing else is left, and never an option that would also be correct', () => {
    const result = createMultipleChoiceOptions(genPl, [...forms, testEntry('x', { pos: 'noun', greek: 'σκύλος' })], 'english-to-greek', alwaysLow)
    if (result.status !== 'available') throw new Error('expected choices')
    const wrong = result.choices.filter((choice) => !choice.isCorrect).map((choice) => choice.text)
    expect(wrong).toContain('σκύλος')
    expect(wrong.filter((text) => ['φίλος', 'φίλο', 'φίλοι'].includes(text))).toHaveLength(1)

    const own = createMultipleChoiceOptions(genPl, forms, 'english-to-greek', alwaysLow)
    expect(own.status).toBe('available')

    const english = createMultipleChoiceOptions(nomPl, [...forms, testEntry('z', { english: 'dog' })], 'greek-to-english', alwaysLow)
    if (english.status !== 'available') throw new Error('expected choices')
    expect(english.choices.map((choice) => choice.text)).not.toContain('friends!')
  })
})
