/**
 * Grammar vocabulary shared by the app and the vocabulary validator.
 * See docs/vocabulary-model.md for the design. Keep this module free of browser and Node APIs.
 */

export const PARTS_OF_SPEECH = ['noun', 'adjective', 'verb', 'pronoun', 'number', 'preposition', 'adverb', 'conjunction', 'interjection', 'expression'] as const
export const GENDERS = ['m', 'f', 'n'] as const
export const CASES = ['nom', 'acc', 'gen', 'voc'] as const
export const NUMBERS = ['sg', 'pl'] as const
export const TENSES = ['present', 'past', 'future'] as const
export const VOICES = ['active'] as const
export const MOODS = ['ind'] as const
export const PERSONS = ['1', '2', '3'] as const
/** Strong (stressed) and weak (unstressed, clitic) pronoun forms: εμένα / με. */
export const EMPHASES = ['strong', 'weak'] as const

export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number]
export type Gender = (typeof GENDERS)[number]
export type Case = (typeof CASES)[number]
export type GrammaticalNumber = (typeof NUMBERS)[number]
export type Tense = (typeof TENSES)[number]
export type Voice = (typeof VOICES)[number]
export type Mood = (typeof MOODS)[number]
export type Person = (typeof PERSONS)[number]
export type Emphasis = (typeof EMPHASES)[number]

/** The grammar columns of a form, in the order used for form keys. Blank (absent) means "does not apply". */
export const FEATURES = ['case', 'number', 'gender', 'tense', 'voice', 'mood', 'person', 'emphasis'] as const
export type Feature = (typeof FEATURES)[number]

export interface Features {
  readonly case?: Case
  readonly number?: GrammaticalNumber
  readonly gender?: Gender
  readonly tense?: Tense
  readonly voice?: Voice
  readonly mood?: Mood
  readonly person?: Person
  readonly emphasis?: Emphasis
}

export const FEATURE_VALUES: { readonly [F in Feature]: readonly string[] } = {
  case: CASES,
  number: NUMBERS,
  gender: GENDERS,
  tense: TENSES,
  voice: VOICES,
  mood: MOODS,
  person: PERSONS,
  emphasis: EMPHASES,
}

/** Stable key for a feature combination, e.g. "acc.pl.m" or "past.active.ind.1.sg" ordered by FEATURES. Empty for invariable forms. */
export function featureKey(features: Features): string {
  return FEATURES.map((feature) => features[feature]).filter(Boolean).join('.')
}

/** Progress ID of a form: word ID plus its grammar, so spelling fixes keep progress. */
export function formId(wordId: string, features: Features): string {
  const key = featureKey(features)
  return key ? `${wordId}:${key}` : wordId
}

export interface Paradigm {
  /** Every form a word with this paradigm must have. */
  readonly slots: readonly Features[]
  /** The form the book lists; it must equal the word's Greek. */
  readonly dictionary: Features
}

function product(dimensions: Partial<{ readonly [F in Feature]: readonly string[] }>): Features[] {
  let combos: Record<string, string>[] = [{}]
  for (const feature of FEATURES) {
    const values = dimensions[feature]
    if (!values) continue
    combos = combos.flatMap((combo) => values.map((value) => ({ ...combo, [feature]: value })))
  }
  return combos as Features[]
}

const THREE_CASES = ['nom', 'acc', 'gen'] as const

/**
 * Named paradigms. A word uses the default for its part of speech unless words.csv names another.
 * To practise a new tense, add it to TENSES and to the verb paradigm: the validator then lists the verbs missing it.
 */
export const PARADIGMS = {
  noun: { slots: product({ case: CASES, number: NUMBERS }), dictionary: { case: 'nom', number: 'sg' } },
  /** Nouns with no plural: proper names and compass points such as Αθήνα, Ελλάδα, Βορράς. */
  'noun-sg': { slots: product({ case: CASES, number: ['sg'] }), dictionary: { case: 'nom', number: 'sg' } },
  /** Nouns with no singular, such as τα ρέστα (change) and τα ψιλά (small change). */
  'noun-pl': { slots: product({ case: CASES, number: ['pl'] }), dictionary: { case: 'nom', number: 'pl' } },
  adjective: { slots: product({ case: CASES, number: NUMBERS, gender: GENDERS }), dictionary: { case: 'nom', number: 'sg', gender: 'm' } },
  verb: {
    slots: product({ tense: TENSES, voice: VOICES, mood: MOODS, person: PERSONS, number: NUMBERS }),
    dictionary: { tense: 'present', voice: 'active', mood: 'ind', person: '1', number: 'sg' },
  },
  /**
   * Personal pronouns of the 1st and 2nd person, one word per person (εγώ, εσύ): a single nominative,
   * then strong and weak accusative and genitive forms (εμένα / με, εμένα / μου), singular and plural.
   */
  'personal-pronoun': {
    slots: NUMBERS.flatMap((number) => [
      { case: 'nom', number },
      ...(['acc', 'gen'] as const).flatMap((grammaticalCase) => EMPHASES.map((emphasis) => ({ case: grammaticalCase, number, emphasis }))),
    ]),
    dictionary: { case: 'nom', number: 'sg' },
  },
  /**
   * The 3rd-person personal pronoun αυτός, which is also the demonstrative "this": per gender and number,
   * the nominative, then strong and weak accusative and genitive (αυτόν / τον, αυτού / του).
   */
  'personal-pronoun-3': {
    slots: NUMBERS.flatMap((number) => GENDERS.flatMap((gender) => [
      { case: 'nom', number, gender },
      ...(['acc', 'gen'] as const).flatMap((grammaticalCase) => EMPHASES.map((emphasis) => ({ case: grammaticalCase, number, gender, emphasis }))),
    ])),
    dictionary: { case: 'nom', number: 'sg', gender: 'm' },
  },
  /** Pronouns that decline like adjectives without a vocative: ποιος, εκείνος, άλλος. */
  'pronoun-gendered': { slots: product({ case: THREE_CASES, number: NUMBERS, gender: GENDERS }), dictionary: { case: 'nom', number: 'sg', gender: 'm' } },
  /** Singular declinable numbers: ένα, εκατόν ένα. The book lists the neuter. */
  'number-sg': { slots: product({ case: THREE_CASES, number: ['sg'], gender: GENDERS }), dictionary: { case: 'nom', number: 'sg', gender: 'n' } },
  /** Plural declinable numbers: τρία, τέσσερα, διακόσια, χίλια. The book lists the neuter. */
  'number-pl': { slots: product({ case: THREE_CASES, number: ['pl'], gender: GENDERS }), dictionary: { case: 'nom', number: 'pl', gender: 'n' } },
  /** Thousands built on the feminine noun χιλιάδες: δύο χιλιάδες. */
  'number-thousands': { slots: product({ case: THREE_CASES, number: ['pl'], gender: ['f'] }), dictionary: { case: 'nom', number: 'pl', gender: 'f' } },
  /** A preposition and its forms joined with the accusative article: σε → στον, στην, στο … */
  'preposition-article': { slots: [{}, ...product({ case: ['acc'], number: NUMBERS, gender: GENDERS })], dictionary: {} },
  invariable: { slots: [{}], dictionary: {} },
} as const satisfies Record<string, Paradigm>

export type ParadigmName = keyof typeof PARADIGMS

export const DEFAULT_PARADIGM: { readonly [P in PartOfSpeech]: ParadigmName } = {
  noun: 'noun',
  adjective: 'adjective',
  verb: 'verb',
  pronoun: 'invariable',
  number: 'invariable',
  preposition: 'preposition-article',
  adverb: 'invariable',
  conjunction: 'invariable',
  interjection: 'invariable',
  expression: 'invariable',
}

/** Definite articles, always in the full form (τον, την), as the learner's teacher recommends. No article in the vocative. */
const ARTICLES: { readonly [G in Gender]: { readonly [N in GrammaticalNumber]: { readonly [C in Exclude<Case, 'voc'>]: string } } } = {
  m: { sg: { nom: 'ο', acc: 'τον', gen: 'του' }, pl: { nom: 'οι', acc: 'τους', gen: 'των' } },
  f: { sg: { nom: 'η', acc: 'την', gen: 'της' }, pl: { nom: 'οι', acc: 'τις', gen: 'των' } },
  n: { sg: { nom: 'το', acc: 'το', gen: 'του' }, pl: { nom: 'τα', acc: 'τα', gen: 'των' } },
}

/** The definite article for a form, or undefined when none applies (vocative, verbs, invariable words). */
export function definiteArticle(features: Features): string | undefined {
  const { case: grammaticalCase, number, gender } = features
  if (!grammaticalCase || grammaticalCase === 'voc' || !number || !gender) return undefined
  return ARTICLES[gender][number][grammaticalCase]
}

const SUBJECT_PRONOUNS: { readonly [P in Person]: { readonly [N in GrammaticalNumber]: string } } = {
  1: { sg: 'εγώ', pl: 'εμείς' },
  2: { sg: 'εσύ', pl: 'εσείς' },
  3: { sg: 'αυτός/αυτή/αυτό', pl: 'αυτοί/αυτές/αυτά' },
}

/** The subject pronoun for a verb form, or undefined for non-verbs. Only verbs have a tense, so pronoun forms never get one. */
export function subjectPronoun(features: Features): string | undefined {
  return features.tense && features.person && features.number ? SUBJECT_PRONOUNS[features.person][features.number] : undefined
}
