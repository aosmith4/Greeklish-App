/**
 * The learner's data in IndexedDB: the vocabulary copy, progress (one record per form), the saved review and a few
 * meta values (see docs/exercise-types-plan.md, S2). This is the only module that touches IndexedDB, as
 * src/pwaUpdate.ts is for the service worker. Settings stay in localStorage (src/localState.ts).
 *
 * Writes are queued so they complete in order. A write that fails reopens the database and is tried once more:
 * Safari can close the database while the app is in the background, and the next write would otherwise fail.
 */
import { isFormProgress, isSetAside, noneSetAside, withAttempt, type AttemptRecord, type FormProgress, type SavedSession, type SetAside } from './localState'

export const DATABASE_NAME = 'greek-learning-app'
/** The format of the records inside the stores, kept in `meta` so a later change can tell old records apart. */
export const FORMAT_VERSION = 1
/** Opening has been seen to hang in some WebKit versions; past this, the database counts as unavailable. */
const OPEN_TIMEOUT_MS = 5000

type StoreName = 'vocabulary' | 'progress' | 'session' | 'meta'
const STORES: readonly StoreName[] = ['vocabulary', 'progress', 'session', 'meta']
/** The key of the one record in `vocabulary` and in `session`. */
const CURRENT = 'current'

export type MetaKey = 'formatVersion' | 'lastAttemptId' | 'persistRequested' | 'setAside'

/** What is read at launch. Progress records that fail their check are left out; the session is checked by its reader. */
export interface StoredState {
  readonly forms: Readonly<Record<string, FormProgress>>
  readonly session: unknown
  readonly lastAttemptId?: string
  /** Forms set aside by hand, when any are; a record that fails its check reads as none. */
  readonly setAside?: SetAside
}

/** The one vocabulary record, unvalidated on read: src/vocabulary.ts checks it. */
export interface VocabularyCacheStore {
  read(): Promise<unknown>
  write(record: unknown): Promise<boolean>
}

export interface Database {
  /** What is stored, or `undefined` when it could not be read. */
  readState(): Promise<StoredState | undefined>
  readonly vocabularyCache: VocabularyCacheStore
  /**
   * One answer, all or nothing: each attempt is added to its form's record as stored now, so answers given in another
   * tab are kept; then the latest attempt ID and, unless `undefined`, the saved review.
   */
  writeAnswer(attempts: readonly AttemptRecord[], lastAttemptId: string, session: SavedSession | undefined): Promise<boolean>
  /**
   * Replaces one form's progress and saves the review, in one transaction: Count as correct, which recomputes the
   * form's progress from what it was before the answer it corrects.
   */
  writeForm(entryId: string, form: FormProgress | undefined, session: SavedSession | undefined): Promise<boolean>
  /** Saves the review, or deletes it when `undefined`. */
  writeSession(session: SavedSession | undefined): Promise<boolean>
  clearProgress(): Promise<boolean>
  deleteProgress(entryIds: readonly string[]): Promise<boolean>
  /**
   * Changes the set-aside list as stored now, in one transaction, so a change made in another tab is kept. A stored
   * list that fails its check counts as none.
   */
  changeSetAside(change: (current: SetAside) => SetAside): Promise<boolean>
  readMeta(key: MetaKey): Promise<unknown>
  writeMeta(key: MetaKey, value: unknown): Promise<boolean>
  /** Resolves once every write queued so far has finished. */
  idle(): Promise<void>
  /** Closes the connection. A later read or write opens it again. */
  close(): void
}

/** Opens the database, creating its stores on first use. Resolves `undefined` when IndexedDB cannot be used. */
export async function openDatabase(factory: IDBFactory | undefined = defaultFactory()): Promise<Database | undefined> {
  if (!factory) return undefined
  try {
    return new IndexedDatabase(factory, await openConnection(factory))
  } catch {
    return undefined
  }
}

/**
 * Asks once for persistent storage, so the browser does not clear the database when the device runs short of space.
 * Browsers that grant it without asking (Safari, Chrome) are asked again only if it was never granted.
 */
export async function requestPersistence(database: Database | undefined, storage: StorageManager | undefined = defaultStorageManager()): Promise<void> {
  if (!database || !storage?.persist || !storage.persisted) return
  try {
    if (await storage.persisted()) return
    if (await database.readMeta('persistRequested') === true) return
    await storage.persist()
    await database.writeMeta('persistRequested', true)
  } catch {
    // Persistence is a request; the database works without it.
  }
}

class IndexedDatabase implements Database {
  private connection: IDBDatabase | undefined
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly factory: IDBFactory, connection: IDBDatabase) {
    this.attach(connection)
  }

  readonly vocabularyCache: VocabularyCacheStore = {
    read: () => this.read(['vocabulary'], (tx) => {
      const request = tx.objectStore('vocabulary').get(CURRENT)
      return () => request.result as unknown
    }, undefined),
    write: (record) => this.write(['vocabulary'], (tx) => { tx.objectStore('vocabulary').put(record, CURRENT) }),
  }

  readState(): Promise<StoredState | undefined> {
    return this.read<StoredState | undefined>(['progress', 'session', 'meta'], (tx) => {
      const progress = tx.objectStore('progress')
      const keys = progress.getAllKeys()
      const values = progress.getAll()
      const session = tx.objectStore('session').get(CURRENT)
      const lastAttemptId = tx.objectStore('meta').get('lastAttemptId')
      const setAside = tx.objectStore('meta').get('setAside')
      return () => {
        const forms: Record<string, FormProgress> = {}
        keys.result.forEach((key, index) => {
          const value: unknown = values.result[index]
          if (typeof key === 'string' && isFormProgress(value)) forms[key] = value
        })
        const attemptId: unknown = lastAttemptId.result
        const aside: unknown = setAside.result
        return {
          forms,
          session: session.result as unknown,
          ...(isSetAside(aside) && Object.keys(aside).length ? { setAside: aside } : {}),
          ...(typeof attemptId === 'string' && attemptId ? { lastAttemptId: attemptId } : {}),
        }
      }
    }, undefined)
  }

  writeAnswer(attempts: readonly AttemptRecord[], lastAttemptId: string, session: SavedSession | undefined): Promise<boolean> {
    return this.write(['progress', 'meta', 'session'], (tx) => {
      const progress = tx.objectStore('progress')
      const byForm = new Map<string, AttemptRecord[]>()
      for (const attempt of attempts) byForm.set(attempt.entryId, [...(byForm.get(attempt.entryId) ?? []), attempt])
      for (const [entryId, forForm] of byForm) {
        const request = progress.get(entryId)
        request.onsuccess = () => {
          const stored: unknown = request.result
          // A record that fails its check is not read at launch either, so it is started again.
          const current = isFormProgress(stored) ? stored : undefined
          progress.put(forForm.reduce<FormProgress | undefined>(withAttempt, current), entryId)
        }
      }
      tx.objectStore('meta').put(lastAttemptId, 'lastAttemptId')
      if (session) tx.objectStore('session').put(session, CURRENT)
    })
  }

  writeForm(entryId: string, form: FormProgress | undefined, session: SavedSession | undefined): Promise<boolean> {
    return this.write(['progress', 'session'], (tx) => {
      if (form) tx.objectStore('progress').put(form, entryId)
      else tx.objectStore('progress').delete(entryId)
      if (session) tx.objectStore('session').put(session, CURRENT)
    })
  }

  writeSession(session: SavedSession | undefined): Promise<boolean> {
    return this.write(['session'], (tx) => {
      const store = tx.objectStore('session')
      if (session) store.put(session, CURRENT)
      else store.delete(CURRENT)
    })
  }

  clearProgress(): Promise<boolean> {
    return this.write(['progress'], (tx) => { tx.objectStore('progress').clear() })
  }

  deleteProgress(entryIds: readonly string[]): Promise<boolean> {
    if (!entryIds.length) return Promise.resolve(true)
    return this.write(['progress'], (tx) => {
      const store = tx.objectStore('progress')
      for (const entryId of entryIds) store.delete(entryId)
    })
  }

  changeSetAside(change: (current: SetAside) => SetAside): Promise<boolean> {
    return this.write(['meta'], (tx) => {
      const meta = tx.objectStore('meta')
      const request = meta.get('setAside')
      request.onsuccess = () => {
        const stored: unknown = request.result
        meta.put(change(isSetAside(stored) ? stored : noneSetAside), 'setAside')
      }
    })
  }

  readMeta(key: MetaKey): Promise<unknown> {
    return this.read(['meta'], (tx) => {
      const request = tx.objectStore('meta').get(key)
      return () => request.result as unknown
    }, undefined)
  }

  writeMeta(key: MetaKey, value: unknown): Promise<boolean> {
    return this.write(['meta'], (tx) => { tx.objectStore('meta').put(value, key) })
  }

  idle(): Promise<void> {
    return this.queue.then(() => undefined)
  }

  close(): void {
    const connection = this.connection
    this.connection = undefined
    try { connection?.close() } catch { /* already closed */ }
  }

  /** Watches a connection so that one the browser closes, or another tab needs closed, is reopened on next use. */
  private attach(connection: IDBDatabase): void {
    this.connection = connection
    connection.onversionchange = () => {
      connection.close()
      if (this.connection === connection) this.connection = undefined
    }
    connection.onclose = () => {
      if (this.connection === connection) this.connection = undefined
    }
  }

  private async open(): Promise<IDBDatabase> {
    if (!this.connection) this.attach(await openConnection(this.factory))
    return this.connection!
  }

  /** Runs `body` in a transaction on the open connection, reopening and trying once more if it fails. */
  private async attempt<T>(stores: readonly StoreName[], mode: IDBTransactionMode, body: (tx: IDBTransaction) => (() => T) | void): Promise<T> {
    try {
      return await transact(await this.open(), stores, mode, body)
    } catch {
      this.close()
      return transact(await this.open(), stores, mode, body)
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task)
    this.queue = result.catch(() => undefined)
    return result
  }

  private write(stores: readonly StoreName[], body: (tx: IDBTransaction) => void): Promise<boolean> {
    return this.enqueue(() => this.attempt(stores, 'readwrite', body).then(() => true, () => false))
  }

  private read<T>(stores: readonly StoreName[], body: (tx: IDBTransaction) => () => T, fallback: T): Promise<T> {
    return this.enqueue(() => this.attempt(stores, 'readonly', body).catch(() => fallback))
  }
}

/** Resolves with what `body` returns once the transaction has committed; rejects if it aborts. */
function transact<T>(connection: IDBDatabase, stores: readonly StoreName[], mode: IDBTransactionMode, body: (tx: IDBTransaction) => (() => T) | void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tx = connection.transaction([...stores], mode)
    let finish: (() => T) | void
    try {
      finish = body(tx)
    } catch (error) {
      try { tx.abort() } catch { /* already finished */ }
      reject(error)
      return
    }
    tx.oncomplete = () => {
      try { resolve(finish ? finish() : (undefined as T)) } catch (error) { reject(error) }
    }
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

/**
 * Opens the database at whatever version it is, creating it with its stores on first use. A database that exists
 * without all the stores (one opened by hand, say from a console snippet, before the app ever ran) is reopened at the
 * next version, which adds the missing ones.
 */
async function openConnection(factory: IDBFactory): Promise<IDBDatabase> {
  const connection = await openRequest(factory)
  if (STORES.every((name) => connection.objectStoreNames.contains(name))) return connection
  const next = connection.version + 1
  connection.close()
  return openRequest(factory, next)
}

function openRequest(factory: IDBFactory, version?: number): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      settled = true
      reject(new Error('IndexedDB did not open in time'))
    }, OPEN_TIMEOUT_MS)
    const done = (outcome: () => void) => {
      clearTimeout(timer)
      if (settled) return false
      settled = true
      outcome()
      return true
    }
    let request: IDBOpenDBRequest
    try {
      request = version === undefined ? factory.open(DATABASE_NAME) : factory.open(DATABASE_NAME, version)
    } catch (error) {
      done(() => reject(error))
      return
    }
    request.onupgradeneeded = () => {
      const connection = request.result
      for (const name of STORES) {
        if (!connection.objectStoreNames.contains(name)) connection.createObjectStore(name)
      }
      request.transaction?.objectStore('meta').put(FORMAT_VERSION, 'formatVersion')
    }
    request.onsuccess = () => {
      // A connection that arrives after the timeout is no longer wanted.
      if (!done(() => resolve(request.result))) request.result.close()
    }
    request.onerror = () => { done(() => reject(request.error ?? new Error('IndexedDB could not be opened'))) }
  })
}

function defaultFactory(): IDBFactory | undefined {
  try { return typeof indexedDB === 'undefined' ? undefined : indexedDB } catch { return undefined }
}

function defaultStorageManager(): StorageManager | undefined {
  try { return typeof navigator === 'undefined' ? undefined : navigator.storage } catch { return undefined }
}
