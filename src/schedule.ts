/**
 * When a form is next due in an activity (see docs/exercise-types-plan.md, S2 and S3). Recorded from the first
 * answer, so Daily Study has real answers to work from. Pure: no React, DOM or storage.
 */

/** [run of right answers, local day the form is next due]. */
export type Schedule = readonly [run: number, due: number]

/** Days until a form is due again, by run: 1 day after a miss, then 3 days, 1, 2, 4, 8 and 12 weeks. */
export const STEPS = [1, 3, 7, 14, 28, 56, 84] as const

/** A right answer by Choices moves a form a step on only this far (1 week); typing is worth more. */
const CHOICES_MAX_RUN = 2

const interval = (run: number) => STEPS[Math.min(run, STEPS.length - 1)]

/**
 * The local calendar day of `date`, counted from 1 January 1970, so "today" follows the device's clock and
 * time zone rather than UTC.
 */
export function localDay(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
}

export interface ScheduledAnswer {
  readonly correct: boolean
  /** True for a right answer by Choices in an activity with Answer by; tapping activities count as typed. */
  readonly choices: boolean
  /** The local day of the answer (see `localDay`). */
  readonly today: number
}

/**
 * The schedule after one first answer. A wrong answer always resets the run, and the form is due the next day.
 * A right answer before the form is due leaves the schedule as it was, so a second review the same evening, or
 * the right repeat of a form missed earlier in a review, does not push it weeks away.
 */
export function nextSchedule(current: Schedule | undefined, { correct, choices, today }: ScheduledAnswer): Schedule {
  if (!correct) return [0, today + STEPS[0]]
  if (current && today < current[1]) return current
  const run = current?.[0] ?? 0
  // Past 1 week, a right answer by Choices keeps the run and brings the form back in a week.
  if (choices && run >= CHOICES_MAX_RUN) return [run, today + interval(CHOICES_MAX_RUN)]
  return [run + 1, today + interval(run + 1)]
}

export function isSchedule(value: unknown): value is Schedule {
  return Array.isArray(value) && value.length === 2 && Number.isSafeInteger(value[0]) && value[0] >= 0 && Number.isSafeInteger(value[1])
}
