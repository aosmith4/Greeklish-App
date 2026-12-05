import { afterEach, describe, expect, test, vi } from 'vitest'
import { APPLY_GUARD_KEY, APPLY_GUARD_WINDOW_MS, SKIP_WAITING_MESSAGE, applyWaitingUpdateAtLaunch, createPwaUpdate, type ServiceWorkerContainerLike, type UpdateDriver } from './pwaUpdate'
import { MemoryGuardStorage, createFakeUpdate } from './test/pwaFakes'

afterEach(() => { vi.useRealTimers() })

describe('createPwaUpdate', () => {
  test('starts with nothing waiting', () => {
    const { update } = createFakeUpdate()
    expect(update.getState()).toEqual({ waiting: false, applying: false, failed: false })
  })

  test('applyUpdate does nothing when no update is waiting', async () => {
    const fake = createFakeUpdate()
    await fake.update.applyUpdate()
    expect(fake.driver.activate).not.toHaveBeenCalled()
    expect(fake.reload).not.toHaveBeenCalled()
  })

  test('applyUpdate activates once, writes the guard, and reloads once even if tapped repeatedly', async () => {
    const fake = createFakeUpdate()
    fake.reportWaiting()
    await Promise.all([fake.update.applyUpdate(), fake.update.applyUpdate()])
    await fake.update.applyUpdate()
    expect(fake.driver.activate).toHaveBeenCalledTimes(1)
    expect(fake.reload).toHaveBeenCalledTimes(1)
    expect(fake.storage.getItem(APPLY_GUARD_KEY)).toBe('1000000')
  })

  test('a failed activation keeps the update waiting, never reloads, and can be retried', async () => {
    let attempts = 0
    const fake = createFakeUpdate({ activate: async () => { if (++attempts === 1) throw new Error('nope') } })
    fake.reportWaiting()
    await fake.update.applyUpdate()
    expect(fake.update.getState()).toEqual({ waiting: true, applying: false, failed: true })
    expect(fake.reload).not.toHaveBeenCalled()
    await fake.update.applyUpdate()
    expect(fake.driver.activate).toHaveBeenCalledTimes(2)
    expect(fake.reload).toHaveBeenCalledTimes(1)
  })

  test('repeated waiting reports stay one waiting state and notify subscribers once', () => {
    const fake = createFakeUpdate()
    const listener = vi.fn()
    fake.update.subscribe(listener)
    fake.reportWaiting(); fake.reportWaiting(); fake.reportWaiting()
    expect(listener).toHaveBeenCalledTimes(1)
    const snapshot = fake.update.getState()
    fake.reportWaiting()
    expect(fake.update.getState()).toBe(snapshot)
  })

  test('a cleared update (applied in another tab) removes the waiting state without reloading', () => {
    const fake = createFakeUpdate()
    fake.reportWaiting()
    fake.reportCleared()
    expect(fake.update.getState().waiting).toBe(false)
    expect(fake.reload).not.toHaveBeenCalled()
  })

  test('checks run at start, on becoming visible, and on the interval; overlapping checks collapse; failures are ignored', async () => {
    vi.useFakeTimers()
    const target = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState }
    target.visibilityState = 'hidden'
    let release: () => void = () => undefined
    let calls = 0
    const driver: UpdateDriver = {
      start: () => undefined,
      check: () => { calls += 1; return calls === 1 ? new Promise<void>(resolve => { release = resolve }) : Promise.reject(new Error('offline')) },
      activate: async () => undefined,
    }
    const update = createPwaUpdate(driver, { document: target as unknown as Document, intervalMs: 1000, storage: new MemoryGuardStorage() })
    const stop = update.start()
    expect(calls).toBe(1) // launch check, still in flight
    target.visibilityState = 'visible'
    target.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toBe(1) // overlapping checks were skipped
    release()
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toBe(2) // interval check; its rejection is swallowed
    target.visibilityState = 'hidden'
    target.dispatchEvent(new Event('visibilitychange'))
    expect(calls).toBe(2)
    target.visibilityState = 'visible'
    target.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toBe(3)
    await expect(update.checkForUpdate()).resolves.toBeUndefined()
    stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls).toBe(4)
  })
})

function fakeContainer(options: { controller?: boolean; waiting?: boolean; hang?: boolean; changeOnSkip?: boolean } = {}) {
  const listeners = new Set<() => void>()
  const posted: unknown[] = []
  const log: string[] = []
  const container: ServiceWorkerContainerLike = {
    controller: options.controller === false ? null : {},
    getRegistration: async () => options.hang ? new Promise(() => undefined)
      : { waiting: options.waiting === false ? null : { postMessage: (m: unknown) => { posted.push(m); log.push('skip-waiting'); if (options.changeOnSkip !== false) queueMicrotask(() => { log.push('controllerchange'); listeners.forEach(l => l()) }) } } },
    addEventListener: (_t, l) => { listeners.add(l) },
    removeEventListener: (_t, l) => { listeners.delete(l) },
  }
  return { container, posted, log, listeners }
}

describe('applyWaitingUpdateAtLaunch', () => {
  const base = () => ({ storage: new MemoryGuardStorage(), now: () => 5_000_000, reload: vi.fn() })

  test('with a waiting worker: skip-waiting, wait for controllerchange, then reload once', async () => {
    const f = fakeContainer(); const o = base()
    o.reload.mockImplementation(() => f.log.push('reload'))
    await expect(applyWaitingUpdateAtLaunch({ ...o, container: f.container })).resolves.toBe('reloading')
    expect(f.posted).toEqual([SKIP_WAITING_MESSAGE])
    expect(f.log).toEqual(['skip-waiting', 'controllerchange', 'reload'])
    expect(o.reload).toHaveBeenCalledTimes(1)
    expect(o.storage.getItem(APPLY_GUARD_KEY)).toBe('5000000')
    expect(f.listeners.size).toBe(0)
  })

  test('unsupported browsers and the very first install render at once, synchronously, and touch nothing', () => {
    const o = base()
    expect(applyWaitingUpdateAtLaunch({ ...o, container: null })).toBe('unsupported')
    const first = fakeContainer({ controller: false })
    expect(applyWaitingUpdateAtLaunch({ ...o, container: first.container })).toBe('first-install')
    expect(first.posted).toEqual([])
    expect(o.reload).not.toHaveBeenCalled()
  })

  test('no waiting worker: nothing is sent and nothing reloads', async () => {
    const f = fakeContainer({ waiting: false }); const o = base()
    await expect(applyWaitingUpdateAtLaunch({ ...o, container: f.container })).resolves.toBe('none-waiting')
    expect(f.posted).toEqual([])
    expect(o.reload).not.toHaveBeenCalled()
  })

  test('times out (bounded wait) and renders normally when the controller never changes', async () => {
    vi.useFakeTimers()
    const f = fakeContainer({ changeOnSkip: false }); const o = base()
    const result = applyWaitingUpdateAtLaunch({ ...o, container: f.container, timeoutMs: 1500 })
    await vi.advanceTimersByTimeAsync(1499)
    await vi.advanceTimersByTimeAsync(2)
    await expect(result).resolves.toBe('timeout')
    expect(o.reload).not.toHaveBeenCalled()
    expect(f.listeners.size).toBe(0) // a late controllerchange cannot reload an already rendered app
  })

  test('times out when the registration lookup itself hangs', async () => {
    vi.useFakeTimers()
    const f = fakeContainer({ hang: true }); const o = base()
    const result = applyWaitingUpdateAtLaunch({ ...o, container: f.container })
    await vi.advanceTimersByTimeAsync(1600)
    await expect(result).resolves.toBe('timeout')
    expect(o.reload).not.toHaveBeenCalled()
  })

  test('an error during lookup renders normally', async () => {
    const f = fakeContainer(); const o = base()
    f.container.getRegistration = async () => { throw new Error('boom') }
    await expect(applyWaitingUpdateAtLaunch({ ...o, container: f.container })).resolves.toBe('error')
    expect(o.reload).not.toHaveBeenCalled()
  })

  test('reload-loop guard: a recent apply suppresses a second automatic apply, until the window passes', async () => {
    const f = fakeContainer(); const o = base()
    await expect(applyWaitingUpdateAtLaunch({ ...o, container: f.container })).resolves.toBe('reloading')
    const again = fakeContainer()
    expect(applyWaitingUpdateAtLaunch({ ...o, container: again.container })).toBe('guarded')
    expect(again.posted).toEqual([])
    expect(o.reload).toHaveBeenCalledTimes(1)
    const later = fakeContainer()
    await expect(applyWaitingUpdateAtLaunch({ ...o, now: () => 5_000_000 + APPLY_GUARD_WINDOW_MS + 1, container: later.container })).resolves.toBe('reloading')
  })

  test('the guard also covers the reload that follows an Update tap', async () => {
    const storage = new MemoryGuardStorage()
    const tapDriver: UpdateDriver = { start: h => h.onWaiting(), check: async () => undefined, activate: async () => undefined }
    const tapped = createPwaUpdate(tapDriver, { storage, now: () => 9_000_000, reload: vi.fn() })
    tapped.start()
    await tapped.applyUpdate()
    const f = fakeContainer()
    expect(applyWaitingUpdateAtLaunch({ container: f.container, storage, now: () => 9_000_100, reload: vi.fn() })).toBe('guarded')
    expect(f.posted).toEqual([])
  })

  test('an unwritable guard storage means no automatic apply (banner fallback), never a possible loop', async () => {
    const f = fakeContainer(); const o = base()
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    await expect(applyWaitingUpdateAtLaunch({ ...o, storage: broken, container: f.container })).resolves.toBe('error')
    expect(f.posted).toEqual([])
    expect(o.reload).not.toHaveBeenCalled()
  })
})
