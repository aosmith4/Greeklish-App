import { usesAnswerBy, type Activity, type ChallengeLevel, type CustomFormFeature, type FormsPreset, type HintPreference, type PalettePreference, type PromptDirectionPreference } from '../localState'

export type View = 'study' | 'statistics' | 'settings' | 'review' | 'summary'
/** The views the tabs lead to. */
export type TabView = Exclude<View, 'review' | 'summary'>
export type Feedback = { correct: boolean; selected?: string; counted?: boolean }

export const activities: readonly { value: Activity; label: string }[] = [
  { value: 'recall', label: 'Meaning' },
  { value: 'articles', label: 'Articles & pronouns' },
  { value: 'forms', label: 'Form building' },
  { value: 'name', label: 'Name the form' },
  { value: 'spelling', label: 'Spelling' },
  { value: 'accent', label: 'Accent' },
  { value: 'agreement', label: 'Agreement' },
  { value: 'listening', label: 'Listening' },
]

/**
 * The Practise tiles on Study, grouped by what they train: Meaning and Listening, then the four grammar activities,
 * then Spelling and Accent. Each has a one-line example of its question and answer.
 */
export const activityTiles: readonly { value: Activity; label: string; example: string; wide?: boolean }[] = [
  { value: 'recall', label: 'Meaning', example: 'φίλος → friend' },
  { value: 'listening', label: 'Listening', example: '🔊 → friend' },
  { value: 'articles', label: 'Articles & pronouns', example: 'φίλους → τους' },
  { value: 'forms', label: 'Form building', example: 'φίλος, acc. pl. → τους φίλους' },
  { value: 'name', label: 'Name the form', example: 'φίλους → acc. pl.' },
  { value: 'agreement', label: 'Agreement', example: 'καλός + φίλος → ο καλός φίλος' },
  { value: 'spelling', label: 'Spelling', example: 'φ_λος → ί' },
  { value: 'accent', label: 'Accent', example: 'φι·λος → φί·λος' },
]

export const activityNotes: Record<Activity, string> = {
  recall: 'Give the meaning of each form in the other language.',
  articles: 'Tap the article for a noun form, or the pronoun for a verb form. Every article that fits the spelling counts.',
  forms: 'See a word and a grammar label, and give that form: nouns with their article; a verb’s pronoun is optional.',
  name: 'See a form and tap its grammar: case and number, or tense and person. Where a spelling fits more than one form, any of them counts.',
  spelling: 'See a word with one vowel sound left out, and tap the letters that fill it: ι, η, υ, ει or οι; ο or ω; ε or αι.',
  accent: 'See a word without its accent, split into syllables, and tap the one that takes the accent.',
  agreement: 'See an adjective, a noun and a case and number, and give the phrase: article, adjective, noun. Any adjective goes with any noun.',
  listening: 'Hear a Greek form without seeing it, and give its meaning in English. The meaning of any word that sounds the same counts.',
}

/** Lower-case answer mode and direction for the Start bar summary: "typing", "choices to Greek". */
const LEVEL_SUMMARY: Record<ChallengeLevel, string> = { 'multiple-choice': 'choices', 'loose-answer': 'typing', 'strict-answer': 'exact typing' }
const DIRECTION_SUMMARY: Record<PromptDirectionPreference, string> = { 'english-to-greek': 'to Greek', 'greek-to-english': 'to English', random: 'in mixed directions' }

export function answerSummary(activity: Activity, level: ChallengeLevel, direction: PromptDirectionPreference): string | undefined {
  if (!usesAnswerBy(activity)) return undefined
  return activity === 'recall' ? `${LEVEL_SUMMARY[level]} ${DIRECTION_SUMMARY[direction]}` : LEVEL_SUMMARY[level]
}

/** Session length on Study, as strings for the segmented control; "0" is no limit. */
export const sessionLengths: readonly { value: string; label: string }[] = [
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '50', label: '50' },
  { value: '0', label: 'No limit' },
]

export const levels: readonly { value: ChallengeLevel; label: string }[] = [
  { value: 'multiple-choice', label: 'Choices' },
  { value: 'loose-answer', label: 'Typing' },
  { value: 'strict-answer', label: 'Exact typing' },
]

export const levelNotes: Record<ChallengeLevel, string> = {
  'multiple-choice': 'Pick the answer from three choices.',
  'loose-answer': 'Type the answer. Accents, punctuation and same-sounding vowels (ι, η, υ, ει, οι) are forgiven. Where there are several meanings, one is enough.',
  'strict-answer': 'Type the answer exactly: every accent and letter counts, capitals and punctuation do not. Where there are several meanings, one is enough.',
}

/** Form building checks every letter: the ending is what it tests, so sound-alike vowels are not forgiven. */
export const formLevelNotes: Record<ChallengeLevel, string> = {
  'multiple-choice': 'Pick the form from three forms of the same word.',
  'loose-answer': 'Type the form. Every letter counts; accents, capitals and punctuation do not.',
  'strict-answer': 'Type the form exactly: every letter and accent counts, capitals and punctuation do not.',
}

/** Listening is answered in English, as Meaning is from Greek; whatever sounds the same counts. */
export const listeningLevelNotes: Record<ChallengeLevel, string> = {
  'multiple-choice': 'Pick the meaning from three. A word that sounds the same is never a wrong choice.',
  'loose-answer': 'Type the meaning in English. Where there are several meanings, one is enough, and so is the meaning of a word that sounds the same.',
  'strict-answer': 'Type the meaning in English exactly: every letter counts, capitals and punctuation do not. The meaning of a word that sounds the same counts too.',
}

/** Agreement checks every letter, like Form building. */
export const agreementLevelNotes: Record<ChallengeLevel, string> = {
  'multiple-choice': 'Pick the phrase from three that differ in the adjective’s ending.',
  'loose-answer': 'Type the phrase. Every letter counts; accents, capitals and punctuation do not.',
  'strict-answer': 'Type the phrase exactly: every letter and accent counts, capitals and punctuation do not.',
}

export const formsPresets: readonly { value: FormsPreset; label: string }[] = [
  { value: 'dictionary', label: 'Dictionary' },
  { value: 'common', label: 'Common' },
  { value: 'all', label: 'All' },
  { value: 'custom', label: 'Custom' },
]

/** Lower-case names for the Start bar summary. */
export const formsPresetSummary: Record<FormsPreset, string> = {
  dictionary: 'dictionary form',
  common: 'common forms',
  all: 'all forms',
  custom: 'custom forms',
}

export const hintPreferences: readonly { value: HintPreference; label: string }[] = [
  { value: 'always', label: 'Always show' },
  { value: 'tap', label: 'Show on tap' },
]

export const palettes: readonly { value: PalettePreference; label: string }[] = [
  { value: 'blue', label: 'Dusty blue' },
  { value: 'sand', label: 'Warm sand' },
]

export const directions: readonly { value: PromptDirectionPreference; label: string }[] = [
  { value: 'english-to-greek', label: 'To Greek' },
  { value: 'greek-to-english', label: 'To English' },
  { value: 'random', label: 'Mixed' },
]

const WORD_TYPE_LABELS: Record<string, string> = {
  noun: 'Nouns', adjective: 'Adjectives', verb: 'Verbs', pronoun: 'Pronouns', number: 'Numbers', preposition: 'Prepositions',
  adverb: 'Adverbs', conjunction: 'Conjunctions', interjection: 'Interjections', expression: 'Expressions',
}

export const wordTypeLabel = (pos: string) => WORD_TYPE_LABELS[pos] ?? pos

/** "at-the-cafe" → "At the cafe". */
export const tagLabel = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1).replace(/-/g, ' ')

export const customGroupLabels: Record<CustomFormFeature, string> = {
  case: 'Case', number: 'Number', gender: 'Gender', tense: 'Tense', person: 'Person', emphasis: 'Pronoun form',
}

const CUSTOM_VALUE_LABELS: Record<string, string> = {
  nom: 'Nominative', acc: 'Accusative', gen: 'Genitive', voc: 'Vocative', sg: 'Singular', pl: 'Plural',
  m: 'Masculine', f: 'Feminine', n: 'Neuter', present: 'Present', past: 'Past', future: 'Future',
  1: '1st', 2: '2nd', 3: '3rd', strong: 'Strong', weak: 'Weak',
}

export const customValueLabel = (value: string) => CUSTOM_VALUE_LABELS[value] ?? value

/** Shown under the header and in Settings when the database cannot be opened. */
export const UNSAVED_NOTE = 'Your answers can’t be saved: this browser’s storage could not be opened. Reviews still work, but progress isn’t kept.'
