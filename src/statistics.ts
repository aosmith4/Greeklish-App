/**
 * First-attempt accuracy statistics. This module is pure: it has no React, DOM or storage
 * dependency. It takes the saved running totals plus an entry-metadata lookup and returns plain data.
 *
 * Definition: accuracy = correct answered prompts / all answered prompts. Every answer counted in
 * the totals is one first attempt at one displayed prompt, including reintroduced prompts.
 */
import { ACTIVITIES, TOTALS_KEYS, type AttemptDirection, type ChallengeLevel, type ProgressTotals } from './localState'

/** A group with fewer answered prompts than this shows "Insufficient data" instead of a percentage. */
export const MIN_ANSWERS_FOR_PERCENT = 10

/** Challenge levels are always listed, in this order. */
export const CHALLENGE_LEVEL_ORDER: readonly ChallengeLevel[] = ['multiple-choice', 'loose-answer', 'strict-answer']
/** Directions are always listed, in this order. */
export const DIRECTION_ORDER: readonly AttemptDirection[] = ['english-to-greek', 'greek-to-english']

export interface EntryMetadata {
  readonly chapter: string
  readonly wordType: string
  /** The word the form belongs to, for the per-word rollup. */
  readonly wordId?: string
}

/** Returns the current vocabulary metadata for an entry ID, or `undefined` if it is not in the vocabulary. */
export type EntryLookup = (entryId: string) => EntryMetadata | undefined

export interface AccuracyGroup {
  /** The chapter, word type, or challenge level this group counts. `overall` for the total. */
  readonly key: string
  readonly answered: number
  readonly correct: number
  /** Whole-number percent (round half up). `undefined` when `answered` is below the threshold. */
  readonly percent: number | undefined
}

export interface Statistics {
  readonly overall: AccuracyGroup
  /** Only chapters with at least one answer. */
  readonly chapters: readonly AccuracyGroup[]
  /** Only word types with at least one answer. */
  readonly wordTypes: readonly AccuracyGroup[]
  /** Always every activity, in `ACTIVITIES` order; an activity with `answered` 0 has no answers yet. */
  readonly activities: readonly AccuracyGroup[]
  /** Recall (Meaning) answers only. Always all three levels; a level with `answered` 0 has no answers yet. */
  readonly challengeLevels: readonly AccuracyGroup[]
  /** Recall (Meaning) answers only. Always both directions; a direction with `answered` 0 has no answers yet. */
  readonly directions: readonly AccuracyGroup[]
  /** Only words with at least one answer, in `wordOrder`; then the rest, sorted. */
  readonly words: readonly WordRollup[]
}

/**
 * One word's accuracy in each activity, over all its forms: φίλος, Meaning 90% · Form building 62%. Shows when a
 * word's meaning is known but its forms are not.
 */
export interface WordRollup {
  readonly wordId: string
  /** Only activities with answers, in `ACTIVITIES` order; each group's key is the activity. */
  readonly activities: readonly AccuracyGroup[]
}

export interface StatisticsInput {
  readonly progress: ProgressTotals
  readonly lookup: EntryLookup
  /** Display order for chapters and word types (the Study screen order). Unlisted keys follow, sorted. */
  readonly chapterOrder?: readonly string[]
  readonly wordTypeOrder?: readonly string[]
  /** Display order for the per-word rollup (the vocabulary's own order). Unlisted words follow, sorted. */
  readonly wordOrder?: readonly string[]
}

/**
 * Whole-number percent of `correct` out of `answered`, rounded half up (62.5 -> 63).
 * Uses integer arithmetic so .5 boundaries never depend on floating-point error.
 */
export function roundedPercent(correct: number, answered: number): number {
  if (answered <= 0) return 0
  return Math.floor((200 * correct + answered) / (2 * answered))
}

/** Forms missing from the current vocabulary are excluded from every group. */
export function computeStatistics({ progress, lookup, chapterOrder = [], wordTypeOrder = [], wordOrder = [] }: StatisticsInput): Statistics {
  const overall = tally()
  const chapters = new Map<string, Tally>()
  const wordTypes = new Map<string, Tally>()
  const levels = new Map<string, Tally>(CHALLENGE_LEVEL_ORDER.map((level) => [level, tally()]))
  const directions = new Map<string, Tally>(DIRECTION_ORDER.map((direction) => [direction, tally()]))
  const activities = new Map<string, Tally>(ACTIVITIES.map((activity) => [activity, tally()]))
  const words = new Map<string, Map<string, Tally>>()

  for (const [entryId, form] of Object.entries(progress.forms)) {
    const metadata = lookup(entryId)
    if (!metadata) continue
    for (const { key, activity, level, direction } of TOTALS_KEYS) {
      const pair = form.c[key]
      if (!pair) continue
      const [answered, correct] = pair
      // Answer mode and direction describe Meaning answers; Articles is always tapped, in Greek.
      const recallOnly = activity === 'recall' ? [levels.get(level)!, directions.get(direction)!] : []
      const word = metadata.wordId === undefined ? [] : [bucket(nested(words, metadata.wordId), activity)]
      for (const target of [overall, bucket(chapters, metadata.chapter), bucket(wordTypes, metadata.wordType), activities.get(activity)!, ...recallOnly, ...word]) {
        add(target, answered, correct)
      }
    }
  }

  return {
    overall: toGroup('overall', overall),
    chapters: ordered(chapters, chapterOrder),
    wordTypes: ordered(wordTypes, wordTypeOrder),
    activities: ACTIVITIES.map((activity) => toGroup(activity, activities.get(activity)!)),
    challengeLevels: CHALLENGE_LEVEL_ORDER.map((level) => toGroup(level, levels.get(level)!)),
    directions: DIRECTION_ORDER.map((direction) => toGroup(direction, directions.get(direction)!)),
    words: orderedKeys(words, wordOrder).map((wordId) => {
      const byActivity = words.get(wordId)!
      return { wordId, activities: ACTIVITIES.filter((activity) => byActivity.has(activity)).map((activity) => toGroup(activity, byActivity.get(activity)!)) }
    }),
  }
}

/** `90%`, or the counts below the threshold (`3 of 4`): short, for one activity of one word. */
export function formatShortAccuracy(group: AccuracyGroup): string {
  return group.percent === undefined ? `${group.correct} of ${group.answered}` : `${group.percent}%`
}

/** `78% (14 of 18)`, or `Insufficient data (9 answered)` below the threshold, or `No answers yet`. */
export function formatAccuracy(group: AccuracyGroup): string {
  if (group.answered === 0) return 'No answers yet'
  if (group.percent === undefined) return `Insufficient data (${group.answered} answered)`
  return `${group.percent}% (${group.correct} of ${group.answered})`
}

interface Tally { answered: number; correct: number }

function tally(): Tally { return { answered: 0, correct: 0 } }

function add(target: Tally, answered: number, correct: number): void {
  target.answered += answered
  target.correct += correct
}

function bucket(map: Map<string, Tally>, key: string): Tally {
  let found = map.get(key)
  if (!found) { found = tally(); map.set(key, found) }
  return found
}

function nested(map: Map<string, Map<string, Tally>>, key: string): Map<string, Tally> {
  let found = map.get(key)
  if (!found) { found = new Map(); map.set(key, found) }
  return found
}

function toGroup(key: string, counts: Tally): AccuracyGroup {
  return {
    key,
    answered: counts.answered,
    correct: counts.correct,
    percent: counts.answered >= MIN_ANSWERS_FOR_PERCENT ? roundedPercent(counts.correct, counts.answered) : undefined,
  }
}

function ordered(map: Map<string, Tally>, order: readonly string[]): readonly AccuracyGroup[] {
  return orderedKeys(map, order).map((key) => toGroup(key, map.get(key)!))
}

/** The keys of `map` in `order`, then any others, sorted. */
function orderedKeys(map: ReadonlyMap<string, unknown>, order: readonly string[]): readonly string[] {
  const listed = new Set(order)
  const known = order.filter((key) => map.has(key))
  const unknown = [...map.keys()].filter((key) => !listed.has(key)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return [...known, ...unknown]
}
