/** Greek spelling helpers shared by the validator and, later, the accent and missing-letter activities. */

const TONOS = '\u0301'
const DIAERESIS = '\u0308'
const VOWELS = new Set(['α', 'ε', 'η', 'ι', 'ο', 'υ', 'ω'])
/** Vowel pairs that are spelled as one syllable nucleus unless split by an accent on the first letter or a diaeresis. */
const DIGRAPHS = new Set(['αι', 'ει', 'οι', 'υι', 'ου', 'αυ', 'ευ', 'ηυ'])

/** Polysyllabic spellings that are pronounced with synizesis and correctly carry no accent. */
export const UNACCENTED_POLYSYLLABLES: ReadonlySet<string> = new Set([
  'ποιος', 'ποια', 'ποιο', 'ποιον', 'ποιου', 'ποιοι', 'ποιους', 'ποιων', 'ποιας', 'ποιες',
  'μια', 'μιας', 'δυο', 'γεια', 'για', 'πιο',
  'πιω', 'πιεις', 'πιει', 'πιουν',
  'γιος', 'γιο', 'γιου', 'γιε', 'γιοι', 'γιους', 'γιων', 'πια',
])

/** Monosyllables that correctly carry an accent. */
export const ACCENTED_MONOSYLLABLES: ReadonlySet<string> = new Set(['ή', 'πού', 'πώς'])

const GREEK_LETTER = /[\u0370-\u03ff\u1f00-\u1fff]/u
const ALLOWED_GREEK_TEXT = /^(?:[\u0370-\u03ff\u1f00-\u1fff !?;,.'’·/()-]|\u0301|\u0308)+$/u

export function containsGreek(text: string): boolean {
  return GREEK_LETTER.test(text)
}

/** True when text is made only of Greek letters, spaces and common punctuation. */
export function isGreekText(text: string): boolean {
  return ALLOWED_GREEK_TEXT.test(text.normalize('NFD'))
}

/** Splits text into lowercase words, dropping punctuation. */
export function greekWords(text: string): string[] {
  return text.toLocaleLowerCase('el').split(/[\s/-]+/).map((word) => word.replace(/[!?;,.'’·()-]/g, '')).filter(Boolean)
}

interface Letter { readonly base: string; readonly accented: boolean; readonly diaeresis: boolean }

function letters(word: string): Letter[] {
  const result: Letter[] = []
  for (const character of word.toLocaleLowerCase('el').normalize('NFD')) {
    const last = result.at(-1)
    if (character === TONOS && last) result[result.length - 1] = { ...last, accented: true }
    else if (character === DIAERESIS && last) result[result.length - 1] = { ...last, diaeresis: true }
    else result.push({ base: character === 'ς' ? 'σ' : character, accented: false, diaeresis: false })
  }
  return result
}

/** Counts written syllables: vowel digraphs count once; synizesis (ποιος, μια) is not detected. */
export function syllableCount(word: string): number {
  const list = letters(word)
  let count = 0
  for (let index = 0; index < list.length; index += 1) {
    const current = list[index]
    if (!VOWELS.has(current.base)) continue
    count += 1
    const next = list[index + 1]
    if (next && VOWELS.has(next.base) && !next.diaeresis && !current.accented && DIGRAPHS.has(current.base + next.base)) index += 1
  }
  return count
}

export function accentCount(word: string): number {
  return [...word.normalize('NFD')].filter((character) => character === TONOS).length
}

/** Weak pronouns that pull a second accent onto the last syllable of a word accented on its third syllable from the end (συλλυπητήριά μου). */
export const ENCLITICS: ReadonlySet<string> = new Set(['μου', 'σου', 'του', 'της', 'μας', 'σας', 'τους', 'τον', 'την', 'το'])

/** Whether each written syllable carries an accent, splitting syllables as syllableCount does. */
function syllableAccents(word: string): boolean[] {
  const list = letters(word)
  const result: boolean[] = []
  for (let index = 0; index < list.length; index += 1) {
    const current = list[index]
    if (!VOWELS.has(current.base)) continue
    const next = list[index + 1]
    if (next && VOWELS.has(next.base) && !next.diaeresis && !current.accented && DIGRAPHS.has(current.base + next.base)) {
      result.push(next.accented)
      index += 1
    } else result.push(current.accented)
  }
  return result
}

/** An enclitic accent: accents on the third syllable from the end and on the last one, and nowhere else. */
function hasEncliticAccent(word: string): boolean {
  const accents = syllableAccents(word)
  return accents.length >= 3 && accents.filter(Boolean).length === 2 && accents.at(-1) === true && accents.at(-3) === true
}

/**
 * Returns a problem description when a single Greek word breaks the accent rules:
 * words of more than one syllable carry exactly one accent, monosyllables none (with known exceptions).
 * A second accent on the last syllable is allowed when the next word is an enclitic pronoun (το νούμερό σου).
 */
export function accentProblem(word: string, nextWord?: string): string | undefined {
  const lower = word.toLocaleLowerCase('el')
  const accents = accentCount(lower)
  const syllables = syllableCount(lower)
  if (accents === 2 && nextWord && ENCLITICS.has(nextWord.toLocaleLowerCase('el')) && hasEncliticAccent(lower)) return undefined
  if (syllables === 0) return undefined
  if (syllables === 1) {
    if (accents > 0 && !ACCENTED_MONOSYLLABLES.has(lower)) return `"${word}" has one syllable and should have no accent`
    return undefined
  }
  if (accents === 0 && UNACCENTED_POLYSYLLABLES.has(lower)) return undefined
  if (accents !== 1) return `"${word}" should have exactly one accent; found ${accents}`
  return undefined
}
