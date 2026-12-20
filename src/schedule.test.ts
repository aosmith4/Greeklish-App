import { expect, test } from 'vitest'
import { localDay, nextSchedule, STEPS, type Schedule } from './schedule'
import { addAttempt, emptyProgress, scheduleKey, type AttemptRecord } from './localState'

const today = 20_000
const right = (choices = false) => ({ correct: true, choices, today })
const wrong = { correct: false, choices: false, today }

test('the steps are 1 and 3 days, then 1, 2, 4, 8 and 12 weeks', () => {
  expect(STEPS).toEqual([1, 3, 7, 14, 28, 56, 84])
})

test('a first right answer starts the run and is due in 3 days; a first miss is due tomorrow', () => {
  expect(nextSchedule(undefined, right())).toEqual([1, today + 3])
  expect(nextSchedule(undefined, right(true))).toEqual([1, today + 3])
  expect(nextSchedule(undefined, wrong)).toEqual([0, today + 1])
})

test('a right typed answer when due moves the form a step on, up to 12 weeks', () => {
  let schedule: Schedule | undefined
  const due: number[] = []
  for (let day = today; due.length < 8; ) {
    schedule = nextSchedule(schedule, { correct: true, choices: false, today: day })
    due.push(schedule[1] - day)
    day = schedule[1]
  }
  expect(due).toEqual([3, 7, 14, 28, 56, 84, 84, 84])
  expect(schedule![0]).toBe(8)
})

test('a wrong answer resets the run, due or not', () => {
  expect(nextSchedule([5, today + 30], wrong)).toEqual([0, today + 1])
  expect(nextSchedule([5, today - 2], wrong)).toEqual([0, today + 1])
})

test('a right answer before the form is due leaves the schedule as it was', () => {
  expect(nextSchedule([0, today + 1], right())).toEqual([0, today + 1])
  expect(nextSchedule([3, today + 10], right(true))).toEqual([3, today + 10])
})

test('a right answer by Choices goes no further than 1 week; past it the run is kept and the form is due in a week', () => {
  expect(nextSchedule([0, today], right(true))).toEqual([1, today + 3])
  expect(nextSchedule([1, today], right(true))).toEqual([2, today + 7])
  expect(nextSchedule([2, today], right(true))).toEqual([2, today + 7])
  expect(nextSchedule([5, today - 3], right(true))).toEqual([5, today + 7])
  expect(nextSchedule([2, today], right(false))).toEqual([3, today + 14])
})

test('the local day follows the local calendar, not UTC', () => {
  expect(localDay(new Date(1970, 0, 1, 0, 0))).toBe(0)
  expect(localDay(new Date(1970, 0, 1, 23, 59))).toBe(0)
  expect(localDay(new Date(1970, 0, 2, 0, 0))).toBe(1)
  const evening = new Date(2026, 11, 20, 23, 59, 59)
  const morning = new Date(2026, 11, 21, 0, 0, 1)
  expect(localDay(morning) - localDay(evening)).toBe(1)
  // A day that is 23 or 25 hours long (a clock change) still counts as one day.
  expect(localDay(new Date(2026, 2, 30, 12)) - localDay(new Date(2026, 2, 29, 12))).toBe(1)
  expect(localDay(new Date(2026, 9, 26, 12)) - localDay(new Date(2026, 9, 25, 12))).toBe(1)
})

test('the local day of a UTC timestamp depends on the time zone it is read in', () => {
  const original = process.env.TZ
  try {
    // 23:30 UTC is still 20 December in London but already 21 December in Athens.
    const instant = new Date('2026-12-20T23:30:00Z')
    process.env.TZ = 'Europe/London'
    const london = localDay(instant)
    process.env.TZ = 'Europe/Athens'
    const athens = localDay(instant)
    expect(athens - london).toBe(1)
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

const attempt = (overrides: Partial<AttemptRecord>): AttemptRecord => ({
  attemptId: 's:1', sessionId: 's', entryId: 'filos:nom.sg.m', recordedAt: '2026-12-20T12:00:00.000Z',
  correct: true, challengeLevel: 'loose-answer', direction: 'english-to-greek', source: 'normal-cycle', ...overrides,
})

test('progress keeps one schedule per activity, and counts as before', () => {
  const day = localDay(new Date('2026-12-20T12:00:00.000Z'))
  let progress = addAttempt(emptyProgress, attempt({}))
  progress = addAttempt(progress, attempt({ attemptId: 's:2', activity: 'forms', challengeLevel: 'multiple-choice', correct: false }))
  progress = addAttempt(progress, attempt({ attemptId: 's:3', activity: 'articles', challengeLevel: 'multiple-choice' }))
  expect(progress.forms['filos:nom.sg.m']).toEqual({
    c: { lg: [1, 1], fmg: [1, 0], amg: [1, 1] },
    s: { r: [1, day + 3], f: [0, day + 1], a: [1, day + 3] },
  })
  expect(progress.lastAttemptId).toBe('s:3')
  expect(scheduleKey('recall')).toBe('r')
  expect(scheduleKey('spelling')).toBe('p')
})

test('tapping activities count as typed; Choices in Meaning, Form building and Agreement count for less', () => {
  const start = { c: {}, s: { r: [2, 0], a: [2, 0], c: [2, 0] } } as const
  const base = { forms: { 'filos:nom.sg.m': start } }
  const day = localDay(new Date('2026-12-20T12:00:00.000Z'))
  const tapped = addAttempt(base, attempt({ activity: 'articles', challengeLevel: 'multiple-choice' }))
  expect(tapped.forms['filos:nom.sg.m'].s.a).toEqual([3, day + 14])
  const chosen = addAttempt(base, attempt({ challengeLevel: 'multiple-choice' }))
  expect(chosen.forms['filos:nom.sg.m'].s.r).toEqual([2, day + 7])
  const agreement = addAttempt(base, attempt({ activity: 'agreement', challengeLevel: 'multiple-choice' }))
  expect(agreement.forms['filos:nom.sg.m'].s.c).toEqual([2, day + 7])
})
