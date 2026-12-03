/**
 * First-attempt accuracy statistics. This module is pure: it has no React, DOM or storage
 * dependency. It takes saved attempt records plus an entry-metadata lookup and returns plain data.
 *
 * Definition: accuracy = correct answered prompts / all answered prompts. Every record is one
 * first attempt at one displayed prompt, including reintroduced prompts, so `source` is not used.
 */
import type { AttemptRecord, ChallengeLevel } from './localState'

/** A group with fewer answered prompts than this shows "Insufficient data" instead of a percentage. */
export const MIN_ANSWERS_FOR_PERCENT = 10

/** Challenge levels are always listed, in this order. */
export const CHALLENGE_LEVEL_ORDER: readonly ChallengeLevel[] = ['multiple-choice', 'loose-answer', 'strict-answer']

export interface EntryMetadata {
  readonly chapter: string
  readonly wordType: string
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
  /** Always all three levels; a level with `answered` 0 has no answers yet. */
  readonly challengeLevels: readonly AccuracyGroup[]
}

export interface StatisticsInput {
  readonly records: readonly AttemptRecord[]
  readonly lookup: EntryLookup
  /** Display order for chapters and word types (the Exercises filter order). Unlisted keys follow, sorted. */
  readonly chapterOrder?: readonly string[]
  readonly wordTypeOrder?: readonly string[]
}

/**
 * Whole-number percent of `correct` out of `answered`, rounded half up (62.5 -> 63).
 * Uses integer arithmetic so .5 boundaries never depend on floating-point error.
 */
export function roundedPercent(correct: number, answered: number): number {
  if (answered <= 0) return 0
  return Math.floor((200 * correct + answered) / (2 * answered))
}

/** Records for entries missing from the current vocabulary are excluded from every group. */
export function computeStatistics({ records, lookup, chapterOrder = [], wordTypeOrder = [] }: StatisticsInput): Statistics {
  const overall = tally()
  const chapters = new Map<string, Tally>()
  const wordTypes = new Map<string, Tally>()
  const levels = new Map<string, Tally>(CHALLENGE_LEVEL_ORDER.map((level) => [level, tally()]))

  for (const record of records) {
    const metadata = lookup(record.entryId)
    if (!metadata) continue
    add(overall, record.correct)
    add(bucket(chapters, metadata.chapter), record.correct)
    add(bucket(wordTypes, metadata.wordType), record.correct)
    add(bucket(levels, record.challengeLevel), record.correct)
  }

  return {
    overall: toGroup('overall', overall),
    chapters: ordered(chapters, chapterOrder),
    wordTypes: ordered(wordTypes, wordTypeOrder),
    challengeLevels: CHALLENGE_LEVEL_ORDER.map((level) => toGroup(level, levels.get(level)!)),
  }
}

/** `78% (14 of 18)`, or `Insufficient data (9 answered)` below the threshold, or `No answers yet`. */
export function formatAccuracy(group: AccuracyGroup): string {
  if (group.answered === 0) return 'No answers yet'
  if (group.percent === undefined) return `Insufficient data (${group.answered} answered)`
  return `${group.percent}% (${group.correct} of ${group.answered})`
}

interface Tally { answered: number; correct: number }

function tally(): Tally { return { answered: 0, correct: 0 } }

function add(target: Tally, correct: boolean): void {
  target.answered += 1
  if (correct) target.correct += 1
}

function bucket(map: Map<string, Tally>, key: string): Tally {
  let found = map.get(key)
  if (!found) { found = tally(); map.set(key, found) }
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
  const known = order.filter((key) => map.has(key))
  const unknown = [...map.keys()].filter((key) => !order.includes(key)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return [...known, ...unknown].map((key) => toGroup(key, map.get(key)!))
}
