/**
 * The learner's progress and saved review, kept in memory and saved to IndexedDB (src/database.ts). Read once at
 * launch; every change updates memory at once and queues the database write, so feedback never waits for storage.
 * Study, Statistics and the review read memory, synchronously. No React or DOM dependency.
 */
import type { Database, StoredState } from './database'
import { addAttempt, emptyProgress, isAttemptRecord, isSavedSession, noneSetAside, retainSetAside, withAttempt, withSetAside, type Activity, type AttemptRecord, type FormProgress, type ProgressTotals, type SavedSession, type SetAside } from './localState'

export interface LearnerStore {
  /** False when the database could not be opened or read: everything works in memory, and nothing is saved. */
  readonly available: boolean
  readonly progress: ProgressTotals
  /** The saved review, checked for shape but not against the vocabulary (see `isUsableSession`). */
  readonly session: SavedSession | undefined
  /** Forms set aside by hand, per activity (see `SetAside`). */
  readonly setAside: SetAside
  /**
   * Sets a form aside in one activity, or puts it back. Memory changes at once; `saved` resolves false when the
   * write failed. Reset progress keeps the list.
   */
  setFormAside(activity: Activity, entryId: string, aside: boolean): Promise<boolean>
  /**
   * Adds one answer to progress and saves it with the review, in one transaction. An answer with the attempt ID
   * recorded last is not counted again; the review is still saved. A review that fails its check is not saved, but
   * the answer still counts. `saved` resolves false when the write failed or the review could not be saved.
   */
  recordAnswer(record: AttemptRecord, session: SavedSession): { readonly recorded: boolean; readonly saved: Promise<boolean> }
  /**
   * Counts an answer recorded as wrong as correct (Count as correct). `record` is the answer as recorded, now with
   * `correct: true`; `before` is the form's progress just before it was recorded. The form's progress becomes
   * `before` with the corrected answer, and is saved with the review in one transaction.
   */
  amendAnswer(record: AttemptRecord, before: FormProgress | undefined, session: SavedSession): Promise<boolean>
  saveSession(session: SavedSession): Promise<boolean>
  clearSession(): Promise<boolean>
  /** Deletes progress only, once the database has done so; a failed reset keeps it. The saved review is kept. */
  resetProgress(): Promise<boolean>
  /** Drops the progress, and the set-aside entries, of forms no longer in the vocabulary. */
  retainOnly(validEntryIds: ReadonlySet<string>): Promise<boolean>
  /** Resolves once every queued write has finished (for tests). */
  idle(): Promise<void>
}

/**
 * Reads progress and the saved review. When they cannot be read the store works without the database, as when it
 * cannot be opened: writing answers over records it could not read would replace them.
 */
export async function loadLearnerStore(database: Database | undefined): Promise<LearnerStore> {
  const state = await database?.readState()
  return state ? learnerStoreFrom(database, state) : learnerStoreFrom(undefined, { forms: {}, session: undefined })
}

/** The store for what was read from the database. A saved review that fails its check is deleted. */
export function learnerStoreFrom(database: Database | undefined, state: StoredState): LearnerStore {
  const session = isSavedSession(state.session) ? state.session : undefined
  if (state.session !== undefined && !session) void database?.writeSession(undefined)
  return new MemoryLearnerStore(database, { forms: state.forms, ...(state.lastAttemptId ? { lastAttemptId: state.lastAttemptId } : {}) }, session, state.setAside ?? noneSetAside)
}

class MemoryLearnerStore implements LearnerStore {
  /**
   * Answers not yet saved: their write failed, so they go with the next answer and count once saving works again.
   * An answer is in here or in one queued write, never both, so it is never added twice.
   */
  private pending: AttemptRecord[] = []
  /** The write of each answer still being saved, by attempt ID: true once stored, false when it failed. */
  private writing = new Map<string, Promise<boolean>>()

  constructor(private readonly database: Database | undefined, private totals: ProgressTotals, private saved: SavedSession | undefined, private aside: SetAside) {}

  get available() { return this.database !== undefined }
  get progress() { return this.totals }
  get session() { return this.saved }
  get setAside() { return this.aside }

  setFormAside(activity: Activity, entryId: string, aside: boolean): Promise<boolean> {
    this.aside = withSetAside(this.aside, activity, entryId, aside)
    // The change is made to the list as stored, so a form set aside in another tab stays set aside.
    return this.database ? this.database.changeSetAside((current) => withSetAside(current, activity, entryId, aside)) : Promise.resolve(false)
  }

  recordAnswer(record: AttemptRecord, session: SavedSession): { readonly recorded: boolean; readonly saved: Promise<boolean> } {
    const validSession = isSavedSession(session)
    if (validSession) this.saved = session
    if (!isAttemptRecord(record)) return { recorded: false, saved: validSession ? this.saveSession(session).then(() => false) : Promise.resolve(false) }
    if (this.totals.lastAttemptId === record.attemptId) return { recorded: false, saved: validSession ? this.saveSession(session) : Promise.resolve(false) }
    this.totals = addAttempt(this.totals, record)
    if (!this.database) return { recorded: true, saved: Promise.resolve(false) }
    const attempts = [...this.pending, record]
    this.pending = []
    const written = this.database.writeAnswer(attempts, record.attemptId, validSession ? session : undefined).then((ok) => {
      // Kept in the order they were given, ahead of any answer recorded since.
      if (!ok) this.pending = [...attempts, ...this.pending]
      return ok
    })
    this.writing.set(record.attemptId, written)
    void written.then(() => { if (this.writing.get(record.attemptId) === written) this.writing.delete(record.attemptId) })
    const saved = written.then((ok) => ok && validSession)
    return { recorded: true, saved }
  }

  amendAnswer(record: AttemptRecord, before: FormProgress | undefined, session: SavedSession): Promise<boolean> {
    if (!isAttemptRecord(record)) return Promise.resolve(false)
    const form = withAttempt(before, record)
    this.totals = { ...this.totals, forms: { ...this.totals.forms, [record.entryId]: form } }
    const validSession = isSavedSession(session)
    if (validSession) this.saved = session
    // The answer's own write may not have finished: once it has, either it is stored, and the form's progress is
    // replaced, or it failed and waits in `pending`, where it is corrected and saved with the next answer.
    const written = this.writing.get(record.attemptId) ?? Promise.resolve(true)
    return written.then((ok) => {
      const waiting = this.pending.findIndex((attempt) => attempt.attemptId === record.attemptId)
      if (!ok || waiting >= 0) {
        if (waiting >= 0) this.pending = this.pending.map((attempt, index) => index === waiting ? record : attempt)
        return validSession ? this.saveSession(session) : false
      }
      return this.database ? this.database.writeForm(record.entryId, form, validSession ? session : undefined).then((saved) => saved && validSession) : false
    })
  }

  saveSession(session: SavedSession): Promise<boolean> {
    if (!isSavedSession(session)) return Promise.resolve(false)
    this.saved = session
    return this.database ? this.database.writeSession(session) : Promise.resolve(false)
  }

  clearSession(): Promise<boolean> {
    this.saved = undefined
    return this.database ? this.database.writeSession(undefined) : Promise.resolve(false)
  }

  async resetProgress(): Promise<boolean> {
    // With no database nothing is stored, so only this visit's answers are cleared.
    if (this.database && !await this.database.clearProgress()) return false
    this.pending = []
    this.totals = { ...emptyProgress, ...(this.totals.lastAttemptId ? { lastAttemptId: this.totals.lastAttemptId } : {}) }
    return true
  }

  retainOnly(validEntryIds: ReadonlySet<string>): Promise<boolean> {
    const asideGone = Object.values(this.aside).some((ids) => ids!.some((id) => !validEntryIds.has(id)))
    const setAsideSaved = asideGone ? this.retainSetAside(validEntryIds) : Promise.resolve(true)
    const removed = Object.keys(this.totals.forms).filter((entryId) => !validEntryIds.has(entryId))
    if (!removed.length) return setAsideSaved
    const forms = { ...this.totals.forms }
    for (const entryId of removed) {
      delete forms[entryId]
    }
    this.pending = this.pending.filter((attempt) => validEntryIds.has(attempt.entryId))
    this.totals = { ...this.totals, forms }
    const progressSaved = this.database ? this.database.deleteProgress(removed) : Promise.resolve(false)
    return Promise.all([setAsideSaved, progressSaved]).then((results) => results.every(Boolean))
  }

  private retainSetAside(validEntryIds: ReadonlySet<string>): Promise<boolean> {
    this.aside = retainSetAside(this.aside, validEntryIds)
    return this.database ? this.database.changeSetAside((current) => retainSetAside(current, validEntryIds)) : Promise.resolve(false)
  }

  idle(): Promise<void> {
    return this.database ? this.database.idle() : Promise.resolve()
  }
}
