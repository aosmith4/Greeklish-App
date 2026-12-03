import type { ChallengeLevel, PromptDirectionPreference } from '../localState'

export type View = 'exercises' | 'statistics' | 'settings' | 'review'
export type Feedback = { correct: boolean; selected?: string }

export const levels: readonly { value: ChallengeLevel; label: string }[] = [
  { value: 'multiple-choice', label: 'Multiple Choice' },
  { value: 'loose-answer', label: 'Loose Answer' },
  { value: 'strict-answer', label: 'Strict Answer' },
]

export const directions: readonly { value: PromptDirectionPreference; label: string }[] = [
  { value: 'english-to-greek', label: 'English to Greek' },
  { value: 'greek-to-english', label: 'Greek to English' },
  { value: 'random', label: 'Random' },
]
