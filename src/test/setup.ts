// Gives every test an IndexedDB of its own, empty at the start (fake-indexeddb, in memory).
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach } from 'vitest'
import { countScheduledTasks } from './database'

countScheduledTasks()

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})
