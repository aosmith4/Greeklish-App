// Gives every test an IndexedDB of its own, empty at the start (fake-indexeddb, in memory).
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach } from 'vitest'
import { countScheduledTasks, settle } from './database'

countScheduledTasks()

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

// A test can end while the app is still saving. Finishing that here keeps React from rendering after the last test,
// when the file's jsdom is gone ("window is not defined"). Runs after the test file's own afterEach.
afterEach(settle)
