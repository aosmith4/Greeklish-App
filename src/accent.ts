/**
 * The Accent activity (docs/exercise-types-plan.md, step 3, A4): the learner sees a word without its accent, with its
 * meaning, and taps the stressed syllable. In a phrase one word is asked at a time; the others keep their accents.
 * Pure: no React, DOM or storage.
 *
 * Principle 4 (never mark a right answer wrong): a word is asked only when putting the accent on any other syllable
 * spells nothing in the vocabulary that the prompt cannot rule out, so exactly one button is right.
 */
import type { AnswerButtonRow } from './articles'
import { fitsPrompt, type SpellingLookup } from './spelling'
import { accentCount, accentedOn, greekLetter, writtenSyllables, withoutAccents } from './vocab/greekText'
import type { VocabularyEntry } from './vocabulary'

/** One word of a spelling to ask about. */
export interface AccentTarget {
  /** The word's place among the spelling's space-separated parts. */
  readonly part: number
  /** Its written syllables, without the accent: the buttons. */
  readonly syllables: readonly string[]
  /** The stressed syllable's position. */
  readonly answer: number
  /** The spelling with this word's accent removed: "τεχνική εταιρεια". */
  readonly display: string
}

const LETTERS_ONLY = /^\p{L}+$/u
/** Leading punctuation, the word, trailing punctuation: "(Αθήνα)" or "καλημέρα!". */
const WORD = /^(\P{L}*)(.*?)(\P{L}*)$/u

function parts(spelling: string): string[] {
  return spelling.normalize('NFC').split(/(\s+)/)
}

/** The spelling with part `index` changed by `change`, keeping its punctuation. */
function replacePart(all: readonly string[], index: number, change: (word: string) => string): string {
  return all.map((part, position) => {
    if (position !== index) return part
    const [, before, word, after] = WORD.exec(part) ?? ['', '', part, '']
    return `${before}${change(word)}${after}`
  }).join('')
}

/**
 * Every word of a spelling that can be asked, before any check against the vocabulary: a word of letters only (not
 * "τον/την/το") with one accent and at least two spoken syllables. Monosyllables (και, ή) and words with an enclitic's
 * second accent (νούμερό σου) are left out.
 */
export function candidateTargets(spelling: string): readonly AccentTarget[] {
  const all = parts(spelling)
  return all.flatMap((part, index) => {
    const word = WORD.exec(part)?.[2] ?? ''
    if (!LETTERS_ONLY.test(word) || accentCount(word) !== 1) return []
    // The buttons split the word as it is shown, unaccented (τσαϊ, with the diaeresis the accent leaves behind).
    // The answer is the syllable that holds the accented letter.
    const syllables = writtenSyllables(withoutAccents(word))
    const accentedLetter = [...word].findIndex((character) => greekLetter(character).accented)
    const answer = syllables.filter((syllable) => syllable.start <= accentedLetter).length - 1
    if (syllables.length < 2 || answer < 0) return []
    return [{ part: index, syllables: syllables.map((syllable) => syllable.text), answer, display: replacePart(all, index, withoutAccents) }]
  })
}

/**
 * The words of this form a prompt can ask: those where an accent on any other syllable spells no entry in the
 * vocabulary that fits the prompt (an alternative spelling of the form, or a form with its meaning that the shown
 * label cannot rule out).
 */
export function accentTargets(entry: VocabularyEntry, spellings: SpellingLookup): readonly AccentTarget[] {
  const all = parts(entry.greek)
  return candidateTargets(entry.greek).filter((target) => target.syllables.every((_, index) => index === target.answer
    || !spellings(replacePart(all, target.part, (word) => accentedOn(word, index))).some((other) => fitsPrompt(entry, other))))
}

/**
 * Where the asked word is in a prompt's spelling, and the same word with its accent cut into the same syllables, so
 * Accent can show the word once with its syllables as buttons in place. The asked word is the one part whose letters
 * are the syllables joined, since every other word keeps its accent. A syllable keeps its length when it takes the
 * accent (ώ for ω, ί for the ϊ that stood for a lost accent), so the accented word is cut at the same places.
 * Returns `undefined` if the word cannot be found.
 */
export function accentWord(shown: string, spelling: string, syllables: readonly string[]): { before: string; after: string; accented: readonly string[] } | undefined {
  const shownParts = parts(shown)
  const spelledParts = parts(spelling)
  const index = shownParts.findIndex((part) => WORD.exec(part)?.[2] === syllables.join(''))
  if (!syllables.length || index < 0 || spelledParts.length !== shownParts.length) return undefined
  const [, lead, , trail] = WORD.exec(shownParts[index])!
  const letters = Array.from(WORD.exec(spelledParts[index])![2])
  let at = 0
  const accented = syllables.map((syllable) => {
    const length = Array.from(syllable).length
    const piece = letters.slice(at, at + length).join('')
    at += length
    return piece
  })
  if (at !== letters.length) return undefined
  return { before: shownParts.slice(0, index).join('') + lead, after: trail + shownParts.slice(index + 1).join(''), accented }
}

/** The row of syllable buttons; a button's value is the syllable's position. */
export function syllableRow(target: AccentTarget): AnswerButtonRow {
  return { label: 'Syllables', buttons: target.syllables.map((syllable, index) => ({ value: String(index), label: syllable })) }
}

/**
 * The forms an Accent session practises, out of the forms the Study choices select: those with a word to ask.
 * Forms of one word spelled alike would show the same word, so only the first is kept.
 */
export function accentPool(eligible: readonly VocabularyEntry[], spellings: SpellingLookup): readonly VocabularyEntry[] {
  const seen = new Set<string>()
  return eligible.filter((entry) => {
    const spelled = `${entry.wordId}|${entry.greek.normalize('NFC').toLocaleLowerCase('el')}`
    if (seen.has(spelled) || accentTargets(entry, spellings).length === 0) return false
    seen.add(spelled)
    return true
  })
}
