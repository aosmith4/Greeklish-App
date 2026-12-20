import { addAttempt, emptyProgress, type AttemptRecord, type ProgressTotals } from '../localState'

/** Progress after these answers, in order, as the app would have recorded them one by one. */
export function progressFrom(records: readonly AttemptRecord[]): ProgressTotals {
  return records.reduce(addAttempt, emptyProgress)
}
