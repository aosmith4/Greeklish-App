/** Greek spelling helpers shared by the validator and the Spelling, Accent and Listening activities. */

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

/** One written Greek letter (NFC), as the Spelling and Accent activities read it. */
export interface GreekLetter {
  /** The lowercase letter without accent or diaeresis; a final ς is σ. */
  readonly base: string
  readonly accented: boolean
  readonly diaeresis: boolean
  /** False for a capital. */
  readonly lower: boolean
}

export function greekLetter(character: string): GreekLetter {
  const lowerCase = character.toLocaleLowerCase('el')
  const marks = [...lowerCase.normalize('NFD')]
  const base = marks[0] ?? ''
  return {
    base: base === 'ς' ? 'σ' : base,
    accented: marks.includes(TONOS),
    diaeresis: marks.includes(DIAERESIS),
    lower: lowerCase === character,
  }
}

/** True when a and b, side by side, are read as one vowel (αι, ει, ου, αυ …): not after an accented a, not before a diaeresis. */
export function formsDigraph(a: GreekLetter | undefined, b: GreekLetter | undefined): boolean {
  return a !== undefined && b !== undefined && VOWELS.has(a.base) && !a.accented && !a.diaeresis && !b.diaeresis && DIGRAPHS.has(a.base + b.base)
}

export const isGreekVowel = (letter: GreekLetter) => VOWELS.has(letter.base)

/** Consonant groups that can begin a Greek word, and so begin a syllable (ά·ντρας, ε·στρά·φη). */
const ONSETS: ReadonlySet<string> = new Set([
  'βγ', 'βδ', 'βλ', 'βρ', 'γδ', 'γκ', 'γλ', 'γν', 'γρ', 'δν', 'δρ', 'θλ', 'θν', 'θρ', 'κλ', 'κμ', 'κν', 'κρ', 'κτ',
  'μν', 'μπ', 'ντ', 'πλ', 'πν', 'πρ', 'πτ', 'σβ', 'σγ', 'σθ', 'σκ', 'σλ', 'σμ', 'σν', 'σπ', 'στ', 'σφ', 'σχ',
  'τζ', 'τμ', 'τρ', 'τσ', 'φθ', 'φλ', 'φν', 'φρ', 'φτ', 'χθ', 'χλ', 'χμ', 'χν', 'χρ', 'χτ',
  'γκλ', 'γκρ', 'μπλ', 'μπρ', 'ντρ', 'σκλ', 'σκρ', 'σπλ', 'σπρ', 'στρ', 'σφρ', 'σχρ', 'φτρ', 'χτρ',
])

/** One written syllable of a word: its characters (NFC) and whether it carries the accent. */
export interface Syllable {
  readonly text: string
  /** Position of its first character in the word's NFC characters. */
  readonly start: number
  /** Position of its vowel's last letter, where an accent goes (εί, αύ). */
  readonly accentAt: number
  readonly accented: boolean
}

/**
 * Splits one word into written syllables for the Accent activity, one per vowel or digraph (αι, ει, οι, ου, αυ, ευ …),
 * as `syllableCount` counts them. Synizesis is not joined (παι·δι·ά, καρ·δι·ά), because the activity asks where the
 * accent is written, and καρδιά and καρδία differ only in that. A consonant group goes with the next vowel when it can
 * begin a Greek word (ά·ντρας, ε·στρά·φη); otherwise its first letter stays behind (θά·λασ·σα, άρ·τος).
 */
export function writtenSyllables(word: string): readonly Syllable[] {
  const characters = [...word.normalize('NFC')]
  const list = characters.map(greekLetter)
  const nuclei: { start: number; end: number }[] = []
  for (let index = 0; index < list.length; index += 1) {
    if (!isGreekVowel(list[index])) continue
    const length = formsDigraph(list[index], list[index + 1]) ? 2 : 1
    nuclei.push({ start: index, end: index + length })
    index += length - 1
  }
  const starts = nuclei.map((nucleus, index) => {
    if (index === 0) return 0
    const cluster = list.slice(nuclei[index - 1].end, nucleus.start).map((letter) => letter.base).join('')
    let onset = Math.min(cluster.length, 1)
    for (let length = Math.min(cluster.length, 3); length > 1; length -= 1) {
      if (ONSETS.has(cluster.slice(-length))) { onset = length; break }
    }
    return nucleus.start - onset
  })
  return nuclei.map((nucleus, index) => ({
    text: characters.slice(starts[index], index + 1 < nuclei.length ? starts[index + 1] : characters.length).join(''),
    start: starts[index],
    accentAt: nucleus.end - 1,
    accented: list.slice(nucleus.start, nucleus.end).some((letter) => letter.accented),
  }))
}

/**
 * The text without accents. An accent that kept two vowels apart becomes a diaeresis on the second, as Greek writes
 * it: τσάι → τσαϊ, ρολόι → ρολοϊ. A diaeresis already there stays (ΐ becomes ϊ).
 */
export function withoutAccents(text: string): string {
  const characters = [...text.normalize('NFC')]
  return characters.map((character, index) => {
    const before = index > 0 ? greekLetter(characters[index - 1]) : undefined
    const plain = character.normalize('NFD').replaceAll(TONOS, '')
    const splitByAccent = before?.accented && !greekLetter(character).diaeresis
      && formsDigraph({ ...before, accented: false }, greekLetter(character))
    return (splitByAccent ? plain + DIAERESIS : plain).normalize('NFC')
  }).join('')
}

/**
 * The word, unaccented, with an accent on syllable `index`, on its vowel's last letter (εί, αύ). A diaeresis that the
 * accent makes unneeded is dropped: τσα·ϊ accented on τσα is τσάι.
 */
export function accentedOn(word: string, index: number): string {
  const plain = withoutAccents(word)
  const syllable = writtenSyllables(plain)[index]
  if (!syllable) return plain
  const characters = [...plain]
  const at = syllable.accentAt
  characters[at] = `${characters[at]}${TONOS}`.normalize('NFC')
  const next = characters[at + 1]
  if (next && greekLetter(next).diaeresis && formsDigraph({ ...greekLetter(characters[at]), accented: false }, { ...greekLetter(next), diaeresis: false })) {
    characters[at + 1] = next.normalize('NFD').replaceAll(DIAERESIS, '').normalize('NFC')
  }
  return characters.join('')
}
