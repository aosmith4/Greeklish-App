/**
 * Daily Study (see docs/behaviour.md, Scheduling and weak forms): the forms due for review today, per activity, from the schedule
 * each answer records (src/schedule.ts). A form is due in an activity once it has been answered there and its due
 * day has come; a form never answered in an activity is never due there, and a set-aside form is not due until it is
 * put back. Pure: no React, DOM or storage.
 */
import { ACTIVITIES, scheduleKey, type Activity, type ProgressTotals, type SetAside } from './localState'
import type { VocabularyEntry } from './vocabulary'
import { isSetAsideIn } from './weakWords'

export interface DailyStudy {
  /** Activities with forms due today, in `ACTIVITIES` order, and how many. */
  readonly due: readonly { readonly activity: Activity; readonly count: number }[]
  /** With nothing due today: the next day forms are due, and how many (a form due in two activities counts twice). */
  readonly next?: { readonly day: number; readonly count: number }
  /** False until some form has a schedule: Daily Study is hidden until then. */
  readonly scheduled: boolean
}

/**
 * What is due today (`today` is a local day, see `localDay`), counted from the schedules in memory, over the forms in
 * the vocabulary (`inVocabulary`). One pass over progress: the activities' form pools are not worked out here, so a
 * count can include a form an activity can no longer ask; `dueForms` leaves it out when the review starts.
 */
export function dailyStudy(progress: ProgressTotals, inVocabulary: ReadonlySet<string>, setAside: SetAside, today: number): DailyStudy {
  const counts = new Map<Activity, number>()
  let scheduled = false
  let nextDay = Number.MAX_SAFE_INTEGER
  let nextCount = 0
  for (const [entryId, form] of Object.entries(progress.forms)) {
    if (!inVocabulary.has(entryId)) continue
    for (const activity of ACTIVITIES) {
      const schedule = form.s[scheduleKey(activity)]
      if (!schedule || isSetAsideIn(setAside, activity, entryId)) continue
      scheduled = true
      const due = schedule[1]
      if (due <= today) counts.set(activity, (counts.get(activity) ?? 0) + 1)
      else if (due < nextDay) { nextDay = due; nextCount = 1 }
      else if (due === nextDay) nextCount += 1
    }
  }
  const due = ACTIVITIES.flatMap((activity) => counts.has(activity) ? [{ activity, count: counts.get(activity)! }] : [])
  return { due, scheduled, ...(!due.length && nextCount ? { next: { day: nextDay, count: nextCount } } : {}) }
}

/**
 * The forms of `pool` due today in this activity, most overdue first; ties go to the shorter run (the form less well
 * known), then to the order of `pool`. Forms set aside in the activity are left out.
 */
export function dueForms(pool: readonly VocabularyEntry[], progress: ProgressTotals, activity: Activity, setAside: SetAside, today: number): readonly VocabularyEntry[] {
  const key = scheduleKey(activity)
  const due = pool.flatMap((entry, index) => {
    const schedule = progress.forms[entry.id]?.s[key]
    return schedule && schedule[1] <= today && !isSetAsideIn(setAside, activity, entry.id) ? [{ entry, index, run: schedule[0], day: schedule[1] }] : []
  })
  return due.sort((a, b) => a.day - b.day || a.run - b.run || a.index - b.index).map(({ entry }) => entry)
}

/** "8 due tomorrow", "3 due in 5 days": when the next forms are due, for a Daily Study with nothing due today. */
export function describeNext(next: NonNullable<DailyStudy['next']>, today: number): string {
  const days = next.day - today
  return `${next.count} due ${days === 1 ? 'tomorrow' : `in ${days} days`}`
}
