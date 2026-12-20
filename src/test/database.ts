import { act } from 'react'
import { DATABASE_NAME, openDatabase, type Database, type StoredState } from '../database'
import type { FormProgress } from '../localState'

/**
 * fake-indexeddb answers on later turns of the event loop (setImmediate), which act() does not wait for. Counting
 * the tasks it schedules lets `settle()` wait exactly until the app has finished launching and saving.
 */
let pendingTasks = 0
const nativeSetImmediate = globalThis.setImmediate
export function countScheduledTasks(): void {
  if (!nativeSetImmediate) throw new Error('setImmediate is needed to run fake-indexeddb in tests')
  globalThis.setImmediate = ((callback: (...args: unknown[]) => void, ...args: unknown[]) => {
    pendingTasks += 1
    return nativeSetImmediate(() => {
      pendingTasks -= 1
      callback(...args)
    })
  }) as typeof setImmediate
}

/** Waits, inside act(), until no database work is left: the launch, and every queued write. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 10_000; turn += 1) {
    await act(async () => { await new Promise<void>((resolve) => nativeSetImmediate(resolve)) })
    if (pendingTasks === 0) return
  }
  throw new Error('database work did not finish')
}

/** Opens this test's database; fails the test if it cannot be opened. */
export async function testDatabase(): Promise<Database> {
  const database = await openDatabase()
  if (!database) throw new Error('the test database could not be opened')
  return database
}

/** Waits for queued writes, closes the connection and opens the database again, as a relaunch of the app does. */
export async function relaunch(database: Database | undefined): Promise<Database> {
  await database?.idle()
  database?.close()
  return testDatabase()
}

/** What the app has saved, once it has finished saving, read through a connection of its own. */
export async function stored(): Promise<StoredState> {
  await settle()
  const database = await testDatabase()
  const state = await database.readState()
  database.close()
  if (!state) throw new Error('the test database could not be read')
  return state
}

/** The saved vocabulary copy, once the app has finished saving. */
export async function storedVocabulary(): Promise<unknown> {
  await settle()
  const database = await testDatabase()
  const record = await database.vocabularyCache.read()
  database.close()
  return record
}

/** Writes progress records straight into this test's database, as an earlier visit would have left them. */
export async function seedProgress(forms: Readonly<Record<string, FormProgress>>): Promise<void> {
  const database = await testDatabase()
  database.close()
  const raw = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  await new Promise<void>((resolve, reject) => {
    const tx = raw.transaction('progress', 'readwrite')
    for (const [entryId, form] of Object.entries(forms)) tx.objectStore('progress').put(form, entryId)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
  raw.close()
}
