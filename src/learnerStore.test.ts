import { expect, test, vi } from 'vitest'
import { loadLearnerStore } from './learnerStore'
import { answeredCount, sessionCompatibilityFingerprint, type AttemptRecord, type SavedSession, type SavedSessionSelection } from './localState'
import { relaunch, testDatabase } from './test/database'

const selection: SavedSessionSelection = { selectedChapters: [], selectedWordTypes: [], challengeLevel: 'loose-answer', promptDirectionPreference: 'english-to-greek' }
const session = (sessionId = 's'): SavedSession => ({
  sessionId,
  selection,
  eligibleEntryIds: ['a', 'b', 'c'],
  compatibilityFingerprint: sessionCompatibilityFingerprint(['a', 'b', 'c'], selection),
  queue: { version: 4 },
})
const record = (attempt: number, entryId = 'a', correct = true): AttemptRecord => ({
  attemptId: `s:${attempt}`, sessionId: 's', entryId, recordedAt: '2026-12-20T10:00:00.000Z', correct,
  challengeLevel: 'loose-answer', direction: 'english-to-greek', source: 'normal-cycle',
})

test('an answer counts at once in memory and is saved with the review', async () => {
  const database = await testDatabase()
  const store = await loadLearnerStore(database)
  const { recorded, saved } = store.recordAnswer(record(1), session())
  expect(recorded).toBe(true)
  expect(answeredCount(store.progress)).toBe(1)
  expect(store.session).toEqual(session())
  expect(await saved).toBe(true)
  const relaunched = await loadLearnerStore(await relaunch(database))
  expect(relaunched.progress).toEqual(store.progress)
  expect(relaunched.session).toEqual(session())
})

test('the same attempt is not counted twice, and the review is still saved', async () => {
  const store = await loadLearnerStore(await testDatabase())
  await store.recordAnswer(record(1), session('first')).saved
  const again = store.recordAnswer(record(1), session('second'))
  expect(again.recorded).toBe(false)
  expect(await again.saved).toBe(true)
  expect(answeredCount(store.progress)).toBe(1)
  expect(store.session?.sessionId).toBe('second')
})

test('an answer whose write failed is saved with the next one', async () => {
  const database = await testDatabase()
  const store = await loadLearnerStore(database)
  const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => { throw new DOMException('closed', 'InvalidStateError') })
  expect(await store.recordAnswer(record(1, 'a'), session()).saved).toBe(false)
  transaction.mockRestore()
  expect(await store.recordAnswer(record(2, 'b'), session()).saved).toBe(true)
  const relaunched = await loadLearnerStore(await relaunch(database))
  expect(Object.keys(relaunched.progress.forms).sort()).toEqual(['a', 'b'])
})

test('a reset deletes progress once the database has, and keeps the saved review', async () => {
  const database = await testDatabase()
  const store = await loadLearnerStore(database)
  await store.recordAnswer(record(1), session()).saved
  const clear = vi.spyOn(database, 'clearProgress').mockResolvedValueOnce(false)
  expect(await store.resetProgress()).toBe(false)
  expect(answeredCount(store.progress)).toBe(1)
  clear.mockRestore()
  expect(await store.resetProgress()).toBe(true)
  expect(answeredCount(store.progress)).toBe(0)
  const relaunched = await loadLearnerStore(await relaunch(database))
  expect(answeredCount(relaunched.progress)).toBe(0)
  expect(relaunched.session).toEqual(session())
  // The latest attempt is kept, so a repeated submit still cannot count.
  expect(relaunched.progress.lastAttemptId).toBe('s:1')
})

test('forms no longer in the vocabulary are dropped', async () => {
  const database = await testDatabase()
  const store = await loadLearnerStore(database)
  store.recordAnswer(record(1, 'a'), session())
  await store.recordAnswer(record(2, 'b'), session()).saved
  expect(await store.retainOnly(new Set(['a']))).toBe(true)
  expect(Object.keys(store.progress.forms)).toEqual(['a'])
  const relaunched = await loadLearnerStore(await relaunch(database))
  expect(Object.keys(relaunched.progress.forms)).toEqual(['a'])
})

test('a stored review that fails its check is deleted at launch', async () => {
  const database = await testDatabase()
  await database.writeSession({ ...session(), compatibilityFingerprint: 'v1-wrong' })
  const store = await loadLearnerStore(database)
  expect(store.session).toBeUndefined()
  await store.idle()
  expect((await database.readState()).session).toBeUndefined()
})

test('without a database everything works in memory, and nothing is reported saved', async () => {
  const store = await loadLearnerStore(undefined)
  expect(store.available).toBe(false)
  const { recorded, saved } = store.recordAnswer(record(1), session())
  expect(recorded).toBe(true)
  expect(await saved).toBe(false)
  expect(answeredCount(store.progress)).toBe(1)
  expect(store.session).toEqual(session())
  expect(await store.clearSession()).toBe(false)
  expect(store.session).toBeUndefined()
  expect(await store.resetProgress()).toBe(true)
  expect(answeredCount(store.progress)).toBe(0)
})
