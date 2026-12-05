import { describe, expect, test, vi } from 'vitest'
import { launchApp } from './launch'
import { APPLY_GUARD_KEY, applyWaitingUpdateAtLaunch, type ServiceWorkerContainerLike } from './pwaUpdate'
import { MemoryGuardStorage } from './test/pwaFakes'

function container(opts: { controller?: boolean; changeOnSkip?: boolean }, log: string[]) {
  const listeners = new Set<() => void>()
  const c: ServiceWorkerContainerLike = {
    controller: opts.controller === false ? null : {},
    getRegistration: async () => ({ waiting: { postMessage: () => { log.push('skip-waiting'); if (opts.changeOnSkip !== false) setTimeout(() => { log.push('controllerchange'); listeners.forEach(l => l()) }, 5) } } }),
    addEventListener: (_t, l) => { listeners.add(l) },
    removeEventListener: (_t, l) => { listeners.delete(l) },
  }
  return c
}
const flush = () => new Promise(resolve => setTimeout(resolve, 30))

describe('launchApp (launch-time apply gate)', () => {
  test('with a waiting worker: activates and reloads before anything renders; the first render never happens', async () => {
    const log: string[] = []
    const render = vi.fn(() => log.push('render'))
    const storage = new MemoryGuardStorage()
    launchApp(render, () => applyWaitingUpdateAtLaunch({ container: container({}, log), storage, now: () => 1, reload: () => log.push('reload') }))
    expect(render).not.toHaveBeenCalled() // delayed while the apply is in flight
    await flush()
    expect(log).toEqual(['skip-waiting', 'controllerchange', 'reload'])
    expect(render).not.toHaveBeenCalled()
  })

  test('timeout renders normally exactly once (the banner is the fallback)', async () => {
    const log: string[] = []
    const render = vi.fn()
    launchApp(render, () => applyWaitingUpdateAtLaunch({ container: container({ changeOnSkip: false }, log), storage: new MemoryGuardStorage(), now: () => 1, reload: () => log.push('reload'), timeoutMs: 20 }))
    expect(render).not.toHaveBeenCalled()
    await flush()
    expect(render).toHaveBeenCalledTimes(1)
    expect(log).toEqual(['skip-waiting'])
  })

  test('no controller (first install) renders synchronously and sends nothing', () => {
    const log: string[] = []
    const render = vi.fn()
    launchApp(render, () => applyWaitingUpdateAtLaunch({ container: container({ controller: false }, log), storage: new MemoryGuardStorage(), reload: () => log.push('reload') }))
    expect(render).toHaveBeenCalledTimes(1)
    expect(log).toEqual([])
  })

  test('the reload-loop guard renders instead of applying a second time', () => {
    const log: string[] = []
    const storage = new MemoryGuardStorage()
    storage.setItem(APPLY_GUARD_KEY, '1000')
    const render = vi.fn()
    launchApp(render, () => applyWaitingUpdateAtLaunch({ container: container({}, log), storage, now: () => 2000, reload: () => log.push('reload') }))
    expect(render).toHaveBeenCalledTimes(1)
    expect(log).toEqual([])
  })

  test('an exception or rejection renders normally', async () => {
    const a = vi.fn(); launchApp(a, () => { throw new Error('x') }); expect(a).toHaveBeenCalledTimes(1)
    const b = vi.fn(); launchApp(b, () => Promise.reject(new Error('x'))); await flush(); expect(b).toHaveBeenCalledTimes(1)
  })

  test('unsupported (jsdom) renders synchronously', () => {
    const render = vi.fn()
    launchApp(render)
    expect(render).toHaveBeenCalledTimes(1)
  })
})
