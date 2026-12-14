/**
 * Letter-by-letter marking for a wrong typed answer, for activities that grade every letter (Form building,
 * Agreement, and Exact typing). Letters are compared the way the level grades them: case never counts, punctuation
 * and extra spaces are ignored, and accents and a final ς count only in Exact typing. No React or DOM dependency.
 */
import type { ChallengeLevel } from './localState'

export interface DiffPart {
  readonly text: string
  /** True for letters that differ: wrong or extra in the typed answer, wrong or missing in the expected one. */
  readonly changed: boolean
}

export interface AnswerDiff {
  readonly typed: readonly DiffPart[]
  readonly expected: readonly DiffPart[]
}

type TypedLevel = Exclude<ChallengeLevel, 'multiple-choice'>

/** The text as shown: punctuation becomes a space, spaces collapse, case and accents stay. */
const shown = (text: string) => Array.from(text.normalize('NFC').replace(/\p{P}+/gu, ' ').replace(/\s+/gu, ' ').trim())

/** What a letter is compared by at this level. */
function keyOf(letter: string, level: TypedLevel): string {
  const lower = letter.toLowerCase()
  return level === 'strict-answer' ? lower : lower.normalize('NFD').replace(/\p{M}+/gu, '').replace(/ς/gu, 'σ')
}

type Step = 'same' | 'swap' | 'extra' | 'missing'

/** The fewest letter changes that turn `typed` into `expected`, as a list of steps (a Levenshtein alignment). */
function align(typed: readonly string[], expected: readonly string[], level: TypedLevel): { cost: number; steps: Step[] } {
  const a = typed.map(letter => keyOf(letter, level))
  const b = expected.map(letter => keyOf(letter, level))
  const cost = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      cost[i][j] = Math.min(cost[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1)
    }
  }
  const steps: Step[] = []
  let i = a.length
  let j = b.length
  // Walking back from the end, a gap is taken before a match when both cost the same, so with a repeated letter
  // the extra or missing one is the later one: τους φίλουςς is marked τους φίλους[ς].
  while (i > 0 || j > 0) {
    if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      steps.push('extra')
      i -= 1
    } else if (j > 0 && cost[i][j] === cost[i][j - 1] + 1) {
      steps.push('missing')
      j -= 1
    } else {
      steps.push(a[i - 1] === b[j - 1] ? 'same' : 'swap')
      i -= 1
      j -= 1
    }
  }
  return { cost: cost[a.length][b.length], steps: steps.reverse() }
}

/** Joins neighbouring letters with the same mark into one part. */
function parts(letters: readonly { readonly text: string; readonly changed: boolean }[]): DiffPart[] {
  const joined: DiffPart[] = []
  for (const letter of letters) {
    const last = joined.at(-1)
    if (last && last.changed === letter.changed) joined[joined.length - 1] = { text: last.text + letter.text, changed: last.changed }
    else joined.push(letter)
  }
  return joined
}

/**
 * Marks the typed answer against the accepted answer it is closest to (so μιλησαν is marked against μιλήσαμε, not
 * εμείς μιλήσαμε). Returns `undefined` for an empty answer, which a reload leaves after feedback.
 */
export function diffAnswer(typed: string, accepted: readonly string[], level: TypedLevel): AnswerDiff | undefined {
  const mine = shown(typed)
  if (!mine.length || !accepted.length) return undefined
  const options = accepted.map(answer => ({ letters: shown(answer), ...align(mine, shown(answer), level) }))
  const best = options.reduce((closest, option) => (option.cost < closest.cost ? option : closest))
  const typedLetters: { text: string; changed: boolean }[] = []
  const expectedLetters: { text: string; changed: boolean }[] = []
  let i = 0
  let j = 0
  for (const step of best.steps) {
    if (step === 'same' || step === 'swap') {
      typedLetters.push({ text: mine[i++], changed: step === 'swap' })
      expectedLetters.push({ text: best.letters[j++], changed: step === 'swap' })
    } else if (step === 'extra') {
      typedLetters.push({ text: mine[i++], changed: true })
    } else {
      expectedLetters.push({ text: best.letters[j++], changed: true })
    }
  }
  return { typed: parts(typedLetters), expected: parts(expectedLetters) }
}
