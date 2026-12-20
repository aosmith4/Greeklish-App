import { expect, test, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { DATABASE_NAME, FORMAT_VERSION, openDatabase, requestPersistence } from './database'
import { sessionCompatibilityFingerprint, type FormProgress, type SavedSession, type SavedSessionSelection } from './localState'
import { relaunch, testDatabase } from './test/database'

const selection: SavedSessionSelection = { selectedChapters: ['1'], selectedWordTypes: [], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek' }
const session = (sessionId: string): SavedSession => ({
  sessionId,
  selection,
  eligibleEntryIds: ['a', 'b'],
  compatibilityFingerprint: sessionCompatibilityFingerprint(['a', 'b'], selection),
  queue: { version: 4, order: ['a', 'b'] },
})
const form = (answered: number, correct: number): FormProgress => ({ c: { lg: [answered, correct] }, s: { r: [correct ? 1 : 0, 20_000] } })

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
  expect(await first.writeAnswer({ a: form(1, 1) }, 's1:1', session('s1'))).toBe(true)
  expect(await first.writeAnswer({ b: form(1, 0) }, 's1:2', session('s1'))).toBe(true)
  expect(await first.vocabularyCache.write({ version: 2, sources: 'csv' })).toBe(true)
  const second = await relaunch(first)
  expect(await second.readState()).toEqual({ forms: { a: form(1, 1), b: form(1, 0) }, session: session('s1'), lastAttemptId: 's1:2' })
  expect(await second.vocabularyCache.read()).toEqual({ version: 2, sources: 'csv' })
})

test('progress records that fail their check are left out when read', async () => {
  const database = await testDatabase()
  await database.writeAnswer({ good: form(2, 1), bad: { c: { lg: [1, 2] }, s: {} } as unknown as FormProgress }, 's:1', session('s'))
  expect(Object.keys((await database.readState()).forms)).toEqual(['good'])
})

test('the review can be cleared, progress cleared or trimmed, and meta written', async () => {
  const database = await testDatabase()
  await database.writeAnswer({ a: form(1, 1), b: form(1, 1), c: form(1, 1) }, 's:1', session('s'))
  expect(await database.deleteProgress(['b'])).toBe(true)
  expect(Object.keys((await database.readState()).forms)).toEqual(['a', 'c'])
  expect(await database.writeSession(undefined)).toBe(true)
  expect((await database.readState()).session).toBeUndefined()
  expect(await database.clearProgress()).toBe(true)
  expect(await database.readState()).toEqual({ forms: {}, session: undefined, lastAttemptId: 's:1' })
  expect(await database.writeMeta('persistRequested', true)).toBe(true)
  expect(await database.readMeta('persistRequested')).toBe(true)
})

test('an interrupted answer write changes neither the count nor the saved review', async () => {
  const first = await testDatabase()
  await first.writeAnswer({ a: form(1, 1) }, 's:1', session('before'))
  // The review cannot be stored, so the whole transaction is rolled back, progress included.
  const originalPut = IDBObjectStore.prototype.put
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === 'session') throw new DOMException('cannot store', 'DataCloneError')
    return originalPut.apply(this, args)
  })
  expect(await first.writeAnswer({ a: form(2, 2) }, 's:2', session('after'))).toBe(false)
  put.mockRestore()
  const second = await relaunch(first)
  expect(await second.readState()).toEqual({ forms: { a: form(1, 1) }, session: session('before'), lastAttemptId: 's:1' })
})
test('a write that finds the connection closed reopens the database and tries once more', async () => {
  const database = await testDatabase()
  const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')
  transaction.mockImplementationOnce(() => { throw new DOMException('The database connection is closing.', 'InvalidStateError') })
  expect(await database.writeAnswer({ a: form(1, 1) }, 's:1', session('s'))).toBe(true)
  transaction.mockRestore()
  expect((await (await relaunch(database)).readState()).lastAttemptId).toBe('s:1')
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
  expect((await database.readState()).session).toEqual(session('two'))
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
  expect((await database.readState()).session).toBeUndefined()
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
