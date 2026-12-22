/**
 * Weak words and Problem words (see docs/behaviour.md, Scheduling and weak forms). Both are worked out from the saved counts,
 * per activity, because a word's meaning can be known while its forms are not: an activity's answer modes and
 * directions are added together. Pure: no React, DOM or storage.
 */
import { scheduleKey, TOTALS_KEYS, type Activity, type FormProgress, type ProgressTotals, type SetAside, type TotalsKey } from './localState'
import type { VocabularyEntry } from './vocabulary'

/**
 * A form is a problem word in an activity once it has been missed there this often and fewer than half its first
 * answers there were right (see `isProblem`). To be tuned after some use.
 */
export const PROBLEM_MIN_MISSES = 6

export interface ActivityCounts {
  readonly answered: number
  readonly correct: number
}

const ACTIVITY_OF_KEY = new Map<TotalsKey, Activity>(TOTALS_KEYS.map(({ key, activity }) => [key, activity]))

/** A form's first answers in one activity, over every answer mode and direction. */
export function activityCounts(form: FormProgress | undefined, activity: Activity): ActivityCounts {
  let answered = 0
  let correct = 0
  for (const [key, pair] of Object.entries(form?.c ?? {})) {
    if (!pair || ACTIVITY_OF_KEY.get(key as TotalsKey) !== activity) continue
    answered += pair[0]
    correct += pair[1]
  }
  return { answered, correct }
}

/**
 * First-attempt accuracy with an allowance for few answers: (right + 1) / (answered + 2). A form missed in its only
 * answer (0.33) then ranks after one right once in ten (0.17); plain accuracy would put it first, at 0%.
 */
export const weakScore = ({ answered, correct }: ActivityCounts) => (correct + 1) / (answered + 2)

export const isProblem = ({ answered, correct }: ActivityCounts) => answered - correct >= PROBLEM_MIN_MISSES && 2 * correct < answered

/** True when the form is set aside in this activity. */
export const isSetAsideIn = (setAside: SetAside, activity: Activity, entryId: string) => setAside[activity]?.includes(entryId) ?? false

/** The forms of `pool` a review of this activity queues: every one but those set aside in it. */
export function queueable(pool: readonly VocabularyEntry[], setAside: SetAside, activity: Activity): readonly VocabularyEntry[] {
  const aside = setAside[activity]
  if (!aside?.length) return pool
  const ids = new Set(aside)
  return pool.filter((entry) => !ids.has(entry.id))
}

/**
 * The forms of `pool` missed at least once in this activity, worst first (see `weakScore`). Ties go to the form due
 * soonest in that activity, then to the order of `pool`. Forms set aside in the activity are left out.
 */
export function weakForms(pool: readonly VocabularyEntry[], progress: ProgressTotals, activity: Activity, setAside: SetAside): readonly VocabularyEntry[] {
  const key = scheduleKey(activity)
  const ranked = queueable(pool, setAside, activity).flatMap((entry, index) => {
    const form = progress.forms[entry.id]
    const counts = activityCounts(form, activity)
    if (counts.correct >= counts.answered) return []
    return [{ entry, index, score: weakScore(counts), due: form?.s[key]?.[1] ?? Number.MAX_SAFE_INTEGER }]
  })
  return ranked.sort((a, b) => a.score - b.score || a.due - b.due || a.index - b.index).map(({ entry }) => entry)
}

export interface FormInActivity extends ActivityCounts {
  readonly entry: VocabularyEntry
  readonly activity: Activity
}

export interface ProblemWords {
  /** Problem words not set aside, by activity in `activities` order, worst first; activities with none are left out. */
  readonly problems: readonly { readonly activity: Activity; readonly forms: readonly FormInActivity[] }[]
  /** Forms set aside, by activity in `activities` order, in the order they were set aside. */
  readonly setAside: readonly { readonly activity: Activity; readonly forms: readonly FormInActivity[] }[]
}

/**
 * The problem words and the set-aside forms, over the forms in the vocabulary (`byId`). A set-aside form is listed
 * there whether or not it is still a problem, and never among the problems.
 */
export function problemWords(progress: ProgressTotals, byId: ReadonlyMap<string, VocabularyEntry>, setAside: SetAside, activities: readonly Activity[]): ProblemWords {
  const problems = activities.map((activity) => {
    const forms = Object.entries(progress.forms).flatMap(([id, form]) => {
      const entry = byId.get(id)
      const counts = activityCounts(form, activity)
      return entry && isProblem(counts) && !isSetAsideIn(setAside, activity, id) ? [{ entry, activity, ...counts }] : []
    })
    return { activity, forms: forms.sort((a, b) => weakScore(a) - weakScore(b) || b.answered - a.answered) }
  })
  const aside = activities.map((activity) => ({
    activity,
    forms: (setAside[activity] ?? []).flatMap((id) => {
      const entry = byId.get(id)
      return entry ? [{ entry, activity, ...activityCounts(progress.forms[id], activity) }] : []
    }),
  }))
  return { problems: problems.filter(({ forms }) => forms.length), setAside: aside.filter(({ forms }) => forms.length) }
}
