/**
 * The Spelling activity (docs/exercise-types-plan.md, step 3, A5): the learner sees a word with one vowel sound
 * left out, κ_λός, with its meaning, and taps the letters that fill the gap: ι η υ ει οι for the /i/ sound, ο ω for
 * /o/, ε αι for /e/. These are the spellings Typing forgives and Exact typing does not. Pure: no React, DOM or storage.
 *
 * Principle 4 (never mark a right answer wrong): a gap is used only when no other option spells a word in the
 * vocabulary that the prompt cannot rule out, so exactly one button is right.
 */
import type { AnswerButtonRow } from './articles'
import { formLabel } from './vocab/hints'
import type { VocabularyEntry } from './vocabulary'

/** The vowel sound a gap stands for. */
export type Sound = 'i' | 'o' | 'e'

/** The spellings of each sound, in the order the buttons stand, without and with an accent. */
const OPTIONS: { readonly [S in Sound]: { readonly plain: readonly string[]; readonly accented: readonly string[] } } = {
  i: { plain: ['ι', 'η', 'υ', 'ει', 'οι'], accented: ['ί', 'ή', 'ύ', 'εί', 'οί'] },
  o: { plain: ['ο', 'ω'], accented: ['ό', 'ώ'] },
  e: { plain: ['ε', 'αι'], accented: ['έ', 'αί'] },
}

const ROW_LABELS: Record<Sound, string> = { i: 'The /i/ sound', o: 'The /o/ sound', e: 'The /e/ sound' }

/** The gap marker in a saved prompt text, "κ_λός". Greek text never contains it. */
export const GAP = '_'

const ACCENTED: Record<string, string> = { ά: 'α', έ: 'ε', ή: 'η', ί: 'ι', ό: 'ο', ύ: 'υ', ώ: 'ω' }
const DIAERESIS: Record<string, string> = { ϊ: 'ι', ϋ: 'υ', ΐ: 'ι', ΰ: 'υ' }
const VOWELS = new Set(['α', 'ε', 'η', 'ι', 'ο', 'υ', 'ω'])
/** Pairs read as one sound unless the first letter is accented or the second has a diaeresis. */
const DIGRAPHS = new Set(['αι', 'ει', 'οι', 'υι', 'ου', 'αυ', 'ευ', 'ηυ'])
/** The digraphs that are gaps; the others (ου, αυ, ευ, ηυ, and the rare υι) are passed over whole. */
const DIGRAPH_SOUNDS: Record<string, Sound> = { αι: 'e', ει: 'i', οι: 'i' }
const SINGLE_SOUNDS: Record<string, Sound> = { ι: 'i', η: 'i', υ: 'i', ο: 'o', ω: 'o', ε: 'e' }

interface Letter { readonly base: string; readonly accented: boolean; readonly diaeresis: boolean; readonly lower: boolean }

function letterOf(character: string): Letter {
  const lowerCase = character.toLocaleLowerCase('el')
  const lower = lowerCase === character
  if (ACCENTED[lowerCase]) return { base: ACCENTED[lowerCase], accented: true, diaeresis: false, lower }
  if (DIAERESIS[lowerCase]) return { base: DIAERESIS[lowerCase], accented: lowerCase === 'ΐ' || lowerCase === 'ΰ', diaeresis: true, lower }
  return { base: lowerCase, accented: false, diaeresis: false, lower }
}

/** True when a and b, side by side, are read as one digraph. */
function joins(a: Letter | undefined, b: Letter | undefined): boolean {
  return a !== undefined && b !== undefined && VOWELS.has(a.base) && !a.accented && !a.diaeresis && !b.diaeresis && DIGRAPHS.has(a.base + b.base)
}

/** One place in a spelling where a vowel sound can be written more than one way. */
export interface Gap {
  /** Position and length in the spelling's characters (NFC). */
  readonly start: number
  readonly length: number
  readonly sound: Sound
  readonly accented: boolean
  /** The letters that fill it, e.g. "ει". */
  readonly answer: string
  /** The buttons on offer, the answer among them. */
  readonly options: readonly string[]
  /** The spelling with the gap marked, "κ_λός". */
  readonly display: string
}

/**
 * Every vowel sound in a spelling that could be written another way, before any check against the vocabulary.
 * Capital letters, letters with or next to a diaeresis, and gaps where an option would join a neighbouring letter
 * into another sound (βο_θάω: ι would make οι) are left out.
 */
export function candidateGaps(spelling: string): readonly Gap[] {
  const characters = [...spelling.normalize('NFC')]
  const letters = characters.map(letterOf)
  const gaps: Gap[] = []
  for (let index = 0; index < letters.length; index += 1) {
    const current = letters[index]
    const next = letters[index + 1]
    let sound: Sound | undefined
    let length = 1
    let accented = current.accented
    if (joins(current, next)) {
      sound = DIGRAPH_SOUNDS[current.base + next.base]
      length = 2
      accented = next.accented
    } else if (!current.diaeresis) {
      sound = SINGLE_SOUNDS[current.base]
    }
    const span = letters.slice(index, index + length)
    const before = letters[index - 1]
    const after = letters[index + length]
    const usable = sound !== undefined
      && span.every((letter) => letter.lower)
      && !before?.diaeresis && !after?.diaeresis
    if (usable && sound) {
      const options = accented ? OPTIONS[sound].accented : OPTIONS[sound].plain
      // Each option must keep its own sound beside the neighbouring letters.
      const keepsSound = options.every((option) => {
        const optionLetters = [...option].map(letterOf)
        return !joins(before, optionLetters[0]) && !joins(optionLetters.at(-1), after)
      })
      const answer = characters.slice(index, index + length).join('')
      if (keepsSound && options.includes(answer)) {
        gaps.push({
          start: index,
          length,
          sound,
          accented,
          answer,
          options,
          display: [...characters.slice(0, index), GAP, ...characters.slice(index + length)].join(''),
        })
      }
    }
    index += length - 1
  }
  return gaps
}

/** The spelling with the gap filled by `option`. */
export function fill(gap: Gap, option: string): string {
  return gap.display.replace(GAP, option)
}

/** Every entry in the vocabulary with a spelling, its own or an alternative. */
export type SpellingLookup = (spelling: string) => readonly VocabularyEntry[]

const key = (spelling: string) => spelling.normalize('NFC').toLocaleLowerCase('el')

/** Builds a lookup from spellings (any capitals) to the entries spelled that way. */
export function spellingLookup(entries: readonly VocabularyEntry[]): SpellingLookup {
  const bySpelling = new Map<string, VocabularyEntry[]>()
  for (const entry of entries) {
    for (const spelling of new Set([entry.greek, ...entry.alt].map(key))) {
      const list = bySpelling.get(spelling)
      if (list) list.push(entry)
      else bySpelling.set(spelling, [entry])
    }
  }
  return (spelling) => bySpelling.get(key(spelling)) ?? []
}

/** The meaning a prompt shows: the English, with the word's note, "friend (male)". */
export function meaningOf(entry: VocabularyEntry): string {
  return entry.englishNote ? `${entry.english} (${entry.englishNote})` : entry.english
}

/** The grammar label a prompt shows: none for the dictionary form, as in Meaning. */
export function labelOf(entry: VocabularyEntry): string {
  return entry.isDictionaryForm ? '' : formLabel(entry.features, entry.pos)
}

/**
 * True when `other` is a right answer to `entry`'s prompt: an alternative spelling of the entry itself, or a form
 * with the same meaning that the shown label cannot rule out. A dictionary form shows no label, so any form with
 * its meaning counts (all forms of καλός mean "good").
 */
function fitsPrompt(entry: VocabularyEntry, other: VocabularyEntry): boolean {
  if (other.id === entry.id) return true
  if (meaningOf(other) !== meaningOf(entry)) return false
  return entry.isDictionaryForm || formLabel(other.features, other.pos) === formLabel(entry.features, entry.pos)
}

/** The gaps a prompt for this form can use: those where every other option is wrong for its meaning and label. */
export function spellingGaps(entry: VocabularyEntry, spellings: SpellingLookup): readonly Gap[] {
  return candidateGaps(entry.greek).filter((gap) => gap.options.every((option) =>
    option === gap.answer || !spellings(fill(gap, option)).some((other) => fitsPrompt(entry, other))))
}

/** The single row of buttons for a gap. */
export function answerRowFor(gap: Gap): AnswerButtonRow {
  return { label: ROW_LABELS[gap.sound], buttons: gap.options.map((option) => ({ value: option, label: option })) }
}

/**
 * The forms a Spelling session practises, out of the forms the Study choices select: those with at least one gap.
 * Forms of one word spelled alike would show the same word, so only the first is kept (γυναίκα once).
 */
export function spellingPool(eligible: readonly VocabularyEntry[], spellings: SpellingLookup): readonly VocabularyEntry[] {
  const seen = new Set<string>()
  return eligible.filter((entry) => {
    const spelled = `${entry.wordId}|${key(entry.greek)}`
    if (seen.has(spelled) || spellingGaps(entry, spellings).length === 0) return false
    seen.add(spelled)
    return true
  })
}
