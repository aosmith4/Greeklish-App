import type { Database, MetaKey, StoredState } from '../database'
import { isSetAside, noneSetAside, withAttempt, type AttemptRecord, type FormProgress, type ProgressTotals, type SavedSession, type SetAside } from '../localState'

/**
 * A database kept in plain memory, for unit tests of code that only needs the `Database` interface. Every write is
 * applied at once; values are copied as IndexedDB copies them. src/database.test.ts covers the real one.
 */
export class MemoryDatabase implements Database {
  forms: Record<string, FormProgress> = {}
  /** The saved review as stored; tests may replace it with anything, as a damaged record would be. */
  session: unknown
  lastAttemptId: string | undefined
  vocabulary: unknown
  meta: Partial<Record<MetaKey, unknown>> = {}
  /** While true, every write fails, as when the device is out of space. */
  failWrites = false
  writes = 0

  /** What a relaunch would read, synchronously. */
  state(): StoredState {
    return {
      forms: structuredClone(this.forms),
      session: structuredClone(this.session),
      ...(this.lastAttemptId ? { lastAttemptId: this.lastAttemptId } : {}),
      ...(Object.keys(this.setAside()).length ? { setAside: this.setAside() } : {}),
    }
  }

  /** The stored set-aside list, as a launch reads it. */
  setAside(): SetAside {
    const stored = this.meta.setAside
    return isSetAside(stored) ? structuredClone(stored) : noneSetAside
  }

  /** Stored progress, in the shape the app keeps in memory. */
  progress(): ProgressTotals {
    return { forms: this.forms, ...(this.lastAttemptId ? { lastAttemptId: this.lastAttemptId } : {}) }
  }

  readState = async () => this.state()
  readonly vocabularyCache = {
    read: async () => structuredClone(this.vocabulary),
    write: async (record: unknown) => this.apply(() => { this.vocabulary = structuredClone(record) }),
  }
  writeAnswer = async (attempts: readonly AttemptRecord[], lastAttemptId: string, session: SavedSession | undefined) => this.apply(() => {
    const forms = { ...this.forms }
    for (const attempt of attempts) forms[attempt.entryId] = withAttempt(forms[attempt.entryId], attempt)
    this.forms = forms
    this.lastAttemptId = lastAttemptId
    if (session) this.session = structuredClone(session)
  })
  writeForm = async (entryId: string, form: FormProgress | undefined, session: SavedSession | undefined) => this.apply(() => {
    const forms = { ...this.forms }
    if (form) forms[entryId] = structuredClone(form)
    else delete forms[entryId]
    this.forms = forms
    if (session) this.session = structuredClone(session)
  })
  writeSession = async (session: SavedSession | undefined) => this.apply(() => { this.session = structuredClone(session) })
  clearProgress = async () => this.apply(() => { this.forms = {} })
  deleteProgress = async (entryIds: readonly string[]) => this.apply(() => {
    this.forms = Object.fromEntries(Object.entries(this.forms).filter(([entryId]) => !entryIds.includes(entryId)))
  })
  changeSetAside = async (change: (current: SetAside) => SetAside) => this.apply(() => { this.meta.setAside = structuredClone(change(this.setAside())) })
  readMeta = async (key: MetaKey) => this.meta[key]
  writeMeta = async (key: MetaKey, value: unknown) => this.apply(() => { this.meta[key] = value })
  idle = async () => {}
  close = () => {}

  private apply(change: () => void): Promise<boolean> {
    this.writes += 1
    if (this.failWrites) return Promise.resolve(false)
    change()
    return Promise.resolve(true)
  }
}
