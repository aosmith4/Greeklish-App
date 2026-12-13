/** Short grammar labels for prompts and feedback: "acc. pl.", "fem. gen. sg.", "past, 2nd pl.", "acc. sg., weak". */
import type { Features, PartOfSpeech } from './grammar'

const CASE_LABELS = { nom: 'nom.', acc: 'acc.', gen: 'gen.', voc: 'voc.' } as const
const NUMBER_LABELS = { sg: 'sg.', pl: 'pl.' } as const
const GENDER_LABELS = { m: 'masc.', f: 'fem.', n: 'neut.' } as const
const PERSON_LABELS = { 1: '1st', 2: '2nd', 3: '3rd' } as const

/**
 * Describes a form's grammar. A noun's gender is a property of the word, not the form, so it is left out.
 * Returns '' for invariable forms.
 */
export function formLabel(features: Features, pos: PartOfSpeech): string {
  const parts: string[] = []
  if (features.tense) {
    parts.push(features.tense)
    if (features.person && features.number) parts.push(`${PERSON_LABELS[features.person]} ${NUMBER_LABELS[features.number]}`)
    return parts.join(', ')
  }
  const words: string[] = []
  if (features.gender && pos !== 'noun') words.push(GENDER_LABELS[features.gender])
  if (features.case) words.push(CASE_LABELS[features.case])
  if (features.number) words.push(NUMBER_LABELS[features.number])
  if (words.length) parts.push(words.join(' '))
  if (features.emphasis) parts.push(features.emphasis)
  return parts.join(', ')
}

const CASE_NAMES = { nom: 'nominative', acc: 'accusative', gen: 'genitive', voc: 'vocative' } as const
const NUMBER_NAMES = { sg: 'singular', pl: 'plural' } as const
const GENDER_NAMES = { m: 'masculine', f: 'feminine', n: 'neuter' } as const
const PERSON_NAMES = { 1: 'first person', 2: 'second person', 3: 'third person' } as const

/** The same description spelled out, for screen readers. */
export function formLabelLong(features: Features, pos: PartOfSpeech): string {
  if (features.tense) {
    return [features.tense === 'past' ? 'simple past' : features.tense, features.person && PERSON_NAMES[features.person], features.number && NUMBER_NAMES[features.number]].filter(Boolean).join(', ')
  }
  return [
    features.gender && pos !== 'noun' ? GENDER_NAMES[features.gender] : undefined,
    features.case && CASE_NAMES[features.case],
    features.number && NUMBER_NAMES[features.number],
    features.emphasis,
  ].filter(Boolean).join(' ')
}
