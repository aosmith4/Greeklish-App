import { expect, test, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { DATABASE_NAME, FORMAT_VERSION, openDatabase, requestPersistence } from './database'
import { sessionCompatibilityFingerprint, withAttempt, type AttemptRecord, type FormProgress, type SavedSession, type SavedSessionSelection } from './localState'
import { relaunch, seedProgress, testDatabase } from './test/database'

const selection: SavedSessionSelection = { selectedChapters: ['1'], selectedWordTypes: [], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek' }
const session = (sessionId: string): SavedSession => ({
  sessionId,
  selection,
  eligibleEntryIds: ['a', 'b'],
  compatibilityFingerprint: sessionCompatibilityFingerprint(['a', 'b'], selection),
  queue: { version: 4, order: ['a', 'b'] },
})
let attempts = 0
/** One answer to form `entryId`, typed, English to Greek. */
const answer = (entryId: string, correct = true): AttemptRecord => ({
  attemptId: `s:${++attempts}`, sessionId: 's', entryId, recordedAt: '2026-01-01T12:00:00.000Z', correct,
  challengeLevel: 'loose-answer', direction: 'english-to-greek', source: 'normal-cycle',
})
/** The record those answers make, from nothing. */
const formOf = (...given: AttemptRecord[]): FormProgress => given.reduce<FormProgress | undefined>(withAttempt, undefined)!
/** Reads the state, failing the test when it cannot be read. */
const read = async (database: { readState(): Promise<unknown> }) => {
  const state = await database.readState()
  if (!state) throw new Error('not read')
  return state as { forms: Record<string, FormProgress>; session: unknown; lastAttemptId?: string }
}

test('a new database has its four stores and the format version', async () => {
  const database = await testDatabase()
  database.close()
  const raw = await new Promise<IDBDatabase>((resolve) => { const request = indexedDB.open(DATABASE_NAME); request.onsuccess = () => resolve(request.result) })
  expect([...raw.objectStoreNames].sort()).toEqual(['meta', 'progress', 'session', 'vocabulary'])
  const version = await new Promise((resolve) => { const request = raw.transaction('meta').objectStore('meta').get('formatVersion'); request.onsuccess = () => resolve(request.result) })
  expect(version).toBe(FORMAT_VERSION)
  raw.close()
})

test('progress, the saved review, the latest attempt and the vocabulary copy survive a relaunch', async () => {
  const first = await testDatabase()
  expect(await first.readState()).toEqual({ forms: {}, session: undefined })
  const a = answer('a'), b = answer('b', false)
  expect(await first.writeAnswer([a], a.attemptId, session('s1'))).toBe(true)
  expect(await first.writeAnswer([b], b.attemptId, session('s1'))).toBe(true)
  expect(await first.vocabularyCache.write({ version: 2, sources: 'csv' })).toBe(true)
  const second = await relaunch(first)
  expect(await second.readState()).toEqual({ forms: { a: formOf(a), b: formOf(b) }, session: session('s1'), lastAttemptId: b.attemptId })
  expect(await second.vocabularyCache.read()).toEqual({ version: 2, sources: 'csv' })
})

test('progress records that fail their check are left out when read, and started again by the next answer', async () => {
  const good = answer('good')
  await seedProgress({ good: formOf(good), bad: { c: { lg: [1, 2] }, s: {} } as unknown as FormProgress })
  const database = await testDatabase()
  expect(Object.keys((await read(database)).forms)).toEqual(['good'])
  const again = answer('bad')
  await database.writeAnswer([again], again.attemptId, session('s'))
  expect((await read(database)).forms.bad).toEqual(formOf(again))
})

test('each answer is added to the record as stored, so answers given in another tab are kept', async () => {
  const one = await testDatabase()
  const other = await testDatabase()
  const first = answer('a'), second = answer('a', false)
  await one.writeAnswer([first], first.attemptId, session('one'))
  // The other tab read progress before the first answer; its answer still adds to it.
  await other.writeAnswer([second], second.attemptId, session('other'))
  expect((await read(one)).forms.a).toEqual(formOf(first, second))
  expect((await read(one)).forms.a.c.lg).toEqual([2, 1])
  one.close(); other.close()
})

test('answers carried over from a failed write are added in one transaction, and the saved review can be left as it is', async () => {
  const database = await testDatabase()
  const kept = session('kept')
  await database.writeSession(kept)
  const earlier = answer('a'), later = answer('a'), other = answer('b')
  expect(await database.writeAnswer([earlier, later, other], other.attemptId, undefined)).toBe(true)
  expect(await read(database)).toEqual({ forms: { a: formOf(earlier, later), b: formOf(other) }, session: kept, lastAttemptId: other.attemptId })
})

test('a read that fails says so instead of returning empty progress', async () => {
  const database = await testDatabase()
  const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => { throw new DOMException('closed', 'InvalidStateError') })
  expect(await database.readState()).toBeUndefined()
  transaction.mockRestore()
})

test('a database that exists without the stores, as one opened by hand would, gets them', async () => {
  // Opening a name with no version creates an empty database: no stores, version 1.
  await new Promise<void>((resolve, reject) => { const request = indexedDB.open(DATABASE_NAME); request.onsuccess = () => { request.result.close(); resolve() }; request.onerror = () => reject(request.error) })
  const database = await testDatabase()
  const a = answer('a')
  expect(await database.writeAnswer([a], a.attemptId, session('s'))).toBe(true)
  expect((await read(database)).forms.a).toEqual(formOf(a))
  database.close()
  // It opens again as it is, at the version it was repaired to.
  expect((await read(await testDatabase())).lastAttemptId).toBe(a.attemptId)
})

test('the review can be cleared, progress cleared or trimmed, and meta written', async () => {
  const database = await testDatabase()
  const last = answer('c')
  await database.writeAnswer([answer('a'), answer('b'), last], last.attemptId, session('s'))
  expect(await database.deleteProgress(['b'])).toBe(true)
  expect(Object.keys((await read(database)).forms)).toEqual(['a', 'c'])
  expect(await database.writeSession(undefined)).toBe(true)
  expect((await read(database)).session).toBeUndefined()
  expect(await database.clearProgress()).toBe(true)
  expect(await database.readState()).toEqual({ forms: {}, session: undefined, lastAttemptId: last.attemptId })
  expect(await database.writeMeta('persistRequested', true)).toBe(true)
  expect(await database.readMeta('persistRequested')).toBe(true)
})

test('an interrupted answer write changes neither the count nor the saved review', async () => {
  const first = await testDatabase()
  const before = answer('a')
  await first.writeAnswer([before], before.attemptId, session('before'))
  // The review cannot be stored, so the whole transaction is rolled back, progress included.
  const originalPut = IDBObjectStore.prototype.put
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === 'session') throw new DOMException('cannot store', 'DataCloneError')
    return originalPut.apply(this, args)
  })
  const after = answer('a')
  expect(await first.writeAnswer([after], after.attemptId, session('after'))).toBe(false)
  put.mockRestore()
  const second = await relaunch(first)
  expect(await second.readState()).toEqual({ forms: { a: formOf(before) }, session: session('before'), lastAttemptId: before.attemptId })
})
test('a write that finds the connection closed reopens the database and tries once more', async () => {
  const database = await testDatabase()
  const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')
  transaction.mockImplementationOnce(() => { throw new DOMException('The database connection is closing.', 'InvalidStateError') })
  const a = answer('a')
  expect(await database.writeAnswer([a], a.attemptId, session('s'))).toBe(true)
  transaction.mockRestore()
  expect((await read(await relaunch(database))).lastAttemptId).toBe(a.attemptId)
})

test('a write fails only when reopening does not help either', async () => {
  const database = await testDatabase()
  const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => { throw new DOMException('closed', 'InvalidStateError') })
  expect(await database.writeSession(session('s'))).toBe(false)
  transaction.mockRestore()
  // Saving works again once the database does.
  expect(await database.writeSession(session('s'))).toBe(true)
})

test('a write fails when the database cannot be opened again', async () => {
  const factory = new IDBFactory()
  const database = (await openDatabase(factory))!
  database.close()
  vi.spyOn(factory, 'open').mockImplementation(() => { throw new DOMException('gone', 'UnknownError') })
  expect(await database.writeSession(session('s'))).toBe(false)
})

test('a connection another tab needs closed is released and reopened on the next write', async () => {
  const database = await testDatabase()
  await database.writeSession(session('one'))
  // Deleting the database asks every open connection to close; without that the delete would wait for ever.
  await new Promise<void>((resolve, reject) => { const request = indexedDB.deleteDatabase(DATABASE_NAME); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error) })
  expect(await database.writeSession(session('two'))).toBe(true)
  expect((await read(database)).session).toEqual(session('two'))
})

test('writes complete in the order they were made', async () => {
  const database = await testDatabase()
  const order: string[] = []
  await Promise.all([
    database.writeSession(session('one')).then(() => order.push('one')),
    database.clearProgress().then(() => order.push('clear')),
    database.writeSession(session('two')).then(() => order.push('two')),
    database.writeSession(undefined).then(() => order.push('none')),
  ])
  expect(order).toEqual(['one', 'clear', 'two', 'none'])
  expect((await read(database)).session).toBeUndefined()
})

test('no database when IndexedDB is missing, cannot open, or does not answer in time', async () => {
  const installed = globalThis.indexedDB
  Reflect.deleteProperty(globalThis, 'indexedDB')
  expect(await openDatabase()).toBeUndefined()
  globalThis.indexedDB = installed
  const failing = new IDBFactory()
  vi.spyOn(failing, 'open').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
  expect(await openDatabase(failing)).toBeUndefined()
  vi.useFakeTimers()
  try {
    const silent = new IDBFactory()
    vi.spyOn(silent, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest)
    const opening = openDatabase(silent)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await opening).toBeUndefined()
  } finally {
    vi.useRealTimers()
  }
})

test('persistent storage is asked for once, and not when already granted', async () => {
  const database = await testDatabase()
  const persist = vi.fn(async () => true)
  const persisted = vi.fn(async () => false)
  const storage = { persist, persisted } as unknown as StorageManager
  await requestPersistence(database, storage)
  await requestPersistence(database, storage)
  expect(persist).toHaveBeenCalledTimes(1)
  const granted = { persist: vi.fn(), persisted: vi.fn(async () => true) } as unknown as StorageManager
  await requestPersistence(await relaunch(database), granted)
  expect(granted.persist).not.toHaveBeenCalled()
  await requestPersistence(undefined, storage)
  await requestPersistence(database, undefined)
})

test('the set-aside list is changed as stored, survives a relaunch and is kept by a progress reset', async () => {
  const database = await testDatabase()
  expect((await read(database)) as object).not.toHaveProperty('setAside')
  expect(await database.changeSetAside((current) => ({ ...current, forms: ['a'] }))).toBe(true)
  // A second connection, as another tab would have, adds to the list instead of writing over it.
  const other = await testDatabase()
  expect(await other.changeSetAside((current) => ({ ...current, recall: ['b'] }))).toBe(true)
  other.close()
  await database.writeAnswer([answer('a')], 's:x', undefined)
  expect(await database.clearProgress()).toBe(true)
  expect((await read(await relaunch(database))) as object).toMatchObject({ forms: {}, setAside: { forms: ['a'], recall: ['b'] } })
})

test('a stored set-aside list that fails its check reads as none, and is started again', async () => {
  const database = await testDatabase()
  await database.writeMeta('setAside', { nonsense: 'x' })
  expect((await read(database)) as object).not.toHaveProperty('setAside')
  await database.changeSetAside((current) => ({ ...current, forms: ['a'] }))
  expect(await database.readMeta('setAside')).toEqual({ forms: ['a'] })
})
