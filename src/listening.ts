/**
 * The Listening activity (L2, A10 in docs/exercise-types-plan.md): a Greek form is heard, not shown, and its meaning
 * is given in English. Many forms sound the same (καλή and καλοί; η φίλη and οι φίλοι), so every meaning of every
 * vocabulary form that sounds like the one heard is right, and none is offered as a wrong choice. Pure: no React,
 * DOM or speech.
 */
import { definiteArticle } from './vocab/grammar'
import { formsDigraph, greekLetter, type GreekLetter } from './vocab/greekText'
import type { VocabularyEntry } from './vocabulary'

/** The sound a vowel letter or digraph makes, where several spellings share one: ι η υ ει οι υι, ο ω, ε αι. */
const VOWEL_SOUNDS: Readonly<Record<string, string>> = {
  ι: 'i', η: 'i', υ: 'i', ει: 'i', οι: 'i', υι: 'i',
  ο: 'o', ω: 'o',
  ε: 'e', αι: 'e',
  α: 'a', ου: 'u',
}

/**
 * What Listening speaks for a form: the Greek as Meaning shows it, nouns with their article ("η φίλη", "του φίλου"),
 * since the article is how a case is heard.
 */
export function spokenText(entry: VocabularyEntry): string {
  const article = entry.pos === 'noun' ? definiteArticle(entry.features) : undefined
  return article ? `${article} ${entry.greek}` : entry.greek
}

/**
 * A key that is the same for two Greek texts that sound the same: letters with one sound merged (ι η υ ει οι, ο ω,
 * ε αι), doubled consonants made single (except γγ, which is said ng), a final ς read as σ; capitals and
 * punctuation ignored. The accent is kept, since stress can be heard (πότε, ποτέ). Words stay apart.
 */
export function soundKey(text: string): string {
  const words = text.normalize('NFC').split(/\s+/u).map((word) => {
    const letters = [...word].map(greekLetter)
    let key = ''
    let previous = ''
    for (let index = 0; index < letters.length; index += 1) {
      const letter = letters[index]
      const next: GreekLetter | undefined = letters[index + 1]
      if (!/\p{L}/u.test(letter.base)) continue
      if (formsDigraph(letter, next)) {
        const pair = letter.base + next!.base
        key += (VOWEL_SOUNDS[pair] ?? pair) + (next!.accented ? '\u0301' : '')
        previous = ''
        index += 1
        continue
      }
      const vowel = VOWEL_SOUNDS[letter.base]
      if (vowel) {
        key += vowel + (letter.accented ? '\u0301' : '')
        previous = ''
        continue
      }
      // A doubled consonant is said once (θάλασσα, θάλασα); γγ is not a doubled γ but ng (Αγγλία).
      if (letter.base === previous && letter.base !== 'γ') continue
      key += letter.base
      previous = letter.base
    }
    return key
  })
  return words.filter(Boolean).join(' ')
}

/** Every form in a vocabulary that sounds like a given one, itself included. */
export type SoundsAlike = (entry: VocabularyEntry) => readonly VocabularyEntry[]

const lookups = new WeakMap<readonly VocabularyEntry[], SoundsAlike>()

/** The forms of `entries` (normally the whole vocabulary) that sound like a form, worked out once per vocabulary. */
export function soundsAlikeLookup(entries: readonly VocabularyEntry[]): SoundsAlike {
  const known = lookups.get(entries)
  if (known) return known
  const byKey = new Map<string, VocabularyEntry[]>()
  for (const entry of entries) {
    const key = soundKey(spokenText(entry))
    const list = byKey.get(key)
    if (list) list.push(entry)
    else byKey.set(key, [entry])
  }
  const lookup: SoundsAlike = (entry) => byKey.get(soundKey(spokenText(entry))) ?? [entry]
  lookups.set(entries, lookup)
  return lookup
}

/**
 * The forms Listening asks: any the Study choices select, Dictionary preset included. Forms of one word that sound
 * alike are asked once (the first), since they cannot be told apart by ear.
 */
export function listeningPool(eligible: readonly VocabularyEntry[]): readonly VocabularyEntry[] {
  const seen = new Set<string>()
  return eligible.filter((entry) => {
    const key = `${entry.wordId}\u0000${soundKey(spokenText(entry))}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
