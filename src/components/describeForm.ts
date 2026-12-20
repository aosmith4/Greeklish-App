import { definiteArticle } from '../vocab/grammar'
import { formLabel } from '../vocab/hints'
import type { VocabularyEntry } from '../vocabulary'

/**
 * A form as the learner meets it: with its article for nouns and adjectives, then its grammar and meaning. A
 * dictionary form's grammar is always the same (nom. sg., present 1st sg.), so it shows the meaning alone.
 */
export function describeForm(entry: VocabularyEntry): { greek: string; detail: string } {
  const article = entry.pos === 'noun' || entry.pos === 'adjective' ? definiteArticle(entry.features) : undefined
  const label = entry.isDictionaryForm ? '' : formLabel(entry.features, entry.pos)
  return { greek: article ? `${article} ${entry.greek}` : entry.greek, detail: label ? `${label}, ${entry.english}` : entry.english }
}
