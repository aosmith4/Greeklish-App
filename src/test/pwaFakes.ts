import { vi } from 'vitest'
import { createPwaUpdate, type GuardStorage, type PwaUpdateController, type UpdateDriver } from '../pwaUpdate'

export class MemoryGuardStorage implements GuardStorage {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

export interface FakeUpdate {
  readonly update: PwaUpdateController
  readonly reload: ReturnType<typeof vi.fn>
  readonly storage: MemoryGuardStorage
  readonly driver: { start: ReturnType<typeof vi.fn>; check: ReturnType<typeof vi.fn>; activate: ReturnType<typeof vi.fn> }
  /** Simulate the browser reporting a waiting worker (also what a newer worker replacing it looks like). */
  reportWaiting(): void
  reportCleared(): void
}

/** The real update controller over a fake driver: no service worker, no timers except what the test fakes. */
export function createFakeUpdate(options: { activate?: () => Promise<void>; check?: () => Promise<void> } = {}): FakeUpdate {
  let handlers: { onWaiting(): void; onCleared(): void } | undefined
  const driver = {
    start: vi.fn((h: { onWaiting(): void; onCleared(): void }) => { handlers = h }),
    check: vi.fn(options.check ?? (async () => undefined)),
    activate: vi.fn(options.activate ?? (async () => undefined)),
  } satisfies UpdateDriver
  const reload = vi.fn()
  const storage = new MemoryGuardStorage()
  const update = createPwaUpdate(driver, { reload, storage, now: () => 1_000_000 })
  update.start()
  return { update, reload, storage, driver, reportWaiting: () => handlers?.onWaiting(), reportCleared: () => handlers?.onCleared() }
}
