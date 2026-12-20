/**
 * The learner's progress and saved review, kept in memory and saved to IndexedDB (src/database.ts). Read once at
 * launch; every change updates memory at once and queues the database write, so feedback never waits for storage.
 * Study, Statistics and the review read memory, synchronously. No React or DOM dependency.
 */
import type { Database, StoredState } from './database'
import { addAttempt, emptyProgress, isAttemptRecord, isSavedSession, type AttemptRecord, type FormProgress, type ProgressTotals, type SavedSession } from './localState'

export interface LearnerStore {
  /** False when the database could not be opened: everything works in memory, and nothing is saved. */
  readonly available: boolean
  readonly progress: ProgressTotals
  /** The saved review, checked for shape but not against the vocabulary (see `isUsableSession`). */
  readonly session: SavedSession | undefined
  /**
   * Adds one answer to progress and saves it with the review, in one transaction. An answer with the attempt ID
   * recorded last is not counted again; the review is still saved. `saved` resolves false when the write failed.
   */
  recordAnswer(record: AttemptRecord, session: SavedSession): { readonly recorded: boolean; readonly saved: Promise<boolean> }
  saveSession(session: SavedSession): Promise<boolean>
  clearSession(): Promise<boolean>
  /** Deletes progress only, once the database has done so; a failed reset keeps it. The saved review is kept. */
  resetProgress(): Promise<boolean>
  /** Drops the progress of forms no longer in the vocabulary. */
  retainOnly(validEntryIds: ReadonlySet<string>): Promise<boolean>
  /** Resolves once every queued write has finished (for tests). */
  idle(): Promise<void>
}

/** Reads progress and the saved review. */
export async function loadLearnerStore(database: Database | undefined): Promise<LearnerStore> {
  return database ? learnerStoreFrom(database, await database.readState()) : learnerStoreFrom(undefined, { forms: {}, session: undefined })
}

/** The store for what was read from the database. A saved review that fails its check is deleted. */
export function learnerStoreFrom(database: Database | undefined, state: StoredState): LearnerStore {
  const session = isSavedSession(state.session) ? state.session : undefined
  if (state.session !== undefined && !session) void database?.writeSession(undefined)
  return new MemoryLearnerStore(database, { forms: state.forms, ...(state.lastAttemptId ? { lastAttemptId: state.lastAttemptId } : {}) }, session)
}

class MemoryLearnerStore implements LearnerStore {
  /** Forms whose last write failed. They go with the next answer, so they count once saving works again. */
  private readonly unsaved = new Set<string>()

  constructor(private readonly database: Database | undefined, private totals: ProgressTotals, private saved: SavedSession | undefined) {}

  get available() { return this.database !== undefined }
  get progress() { return this.totals }
  get session() { return this.saved }

  recordAnswer(record: AttemptRecord, session: SavedSession): { readonly recorded: boolean; readonly saved: Promise<boolean> } {
    if (!isSavedSession(session)) return { recorded: false, saved: Promise.resolve(false) }
    this.saved = session
    if (!isAttemptRecord(record)) return { recorded: false, saved: this.saveSession(session).then(() => false) }
    if (this.totals.lastAttemptId === record.attemptId) return { recorded: false, saved: this.saveSession(session) }
    this.totals = addAttempt(this.totals, record)
    if (!this.database) return { recorded: true, saved: Promise.resolve(false) }
    this.unsaved.add(record.entryId)
    const forms: Record<string, FormProgress> = {}
    for (const entryId of this.unsaved) {
      const form = this.totals.forms[entryId]
      if (form) forms[entryId] = form
    }
    const written = new Set(this.unsaved)
    const saved = this.database.writeAnswer(forms, record.attemptId, session).then((ok) => {
      if (ok) for (const entryId of written) this.unsaved.delete(entryId)
      return ok
    })
    return { recorded: true, saved }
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
    this.unsaved.clear()
    this.totals = { ...emptyProgress, ...(this.totals.lastAttemptId ? { lastAttemptId: this.totals.lastAttemptId } : {}) }
    return true
  }

  retainOnly(validEntryIds: ReadonlySet<string>): Promise<boolean> {
    const removed = Object.keys(this.totals.forms).filter((entryId) => !validEntryIds.has(entryId))
    if (!removed.length) return Promise.resolve(true)
    const forms = { ...this.totals.forms }
    for (const entryId of removed) {
      delete forms[entryId]
      this.unsaved.delete(entryId)
    }
    this.totals = { ...this.totals, forms }
    return this.database ? this.database.deleteProgress(removed) : Promise.resolve(false)
  }

  idle(): Promise<void> {
    return this.database ? this.database.idle() : Promise.resolve()
  }
}
