import type { ChallengeLevel, FormsPreset, HintPreference, PromptDirectionPreference } from '../localState'

export type View = 'exercises' | 'statistics' | 'settings' | 'review'
export type Feedback = { correct: boolean; selected?: string }

export const levels: readonly { value: ChallengeLevel; label: string }[] = [
  { value: 'multiple-choice', label: 'Multiple Choice' },
  { value: 'loose-answer', label: 'Loose Answer' },
  { value: 'strict-answer', label: 'Strict Answer' },
]

export const formsPresets: readonly { value: FormsPreset; label: string }[] = [
  { value: 'dictionary', label: 'Dictionary form' },
  { value: 'common', label: 'Common forms' },
  { value: 'all', label: 'All forms' },
]

export const hintPreferences: readonly { value: HintPreference; label: string }[] = [
  { value: 'always', label: 'Always show' },
  { value: 'tap', label: 'Show on tap' },
]

const WORD_TYPE_LABELS: Record<string, string> = {
  noun: 'Nouns', adjective: 'Adjectives', verb: 'Verbs', pronoun: 'Pronouns', number: 'Numbers', preposition: 'Prepositions',
  adverb: 'Adverbs', conjunction: 'Conjunctions', interjection: 'Interjections', expression: 'Expressions',
}

export const wordTypeLabel = (pos: string) => WORD_TYPE_LABELS[pos] ?? pos

export const directions: readonly { value: PromptDirectionPreference; label: string }[] = [
  { value: 'english-to-greek', label: 'English to Greek' },
  { value: 'greek-to-english', label: 'Greek to English' },
  { value: 'random', label: 'Random' },
]
