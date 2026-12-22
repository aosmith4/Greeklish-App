// The only module that touches service-worker registration (see docs/behaviour.md, App updates).
//
// Rules this module enforces:
//  - skipWaiting is requested only (a) by applyUpdate(), i.e. a tap on "Update now", or
//    (b) by applyWaitingUpdateAtLaunch(), which runs before the first render. Never while the app is rendered.
//  - A reload only happens in the tab that applied the update.
//  - A timestamped sessionStorage key stops one apply-reload from triggering another automatic apply.
import { registerSW } from 'virtual:pwa-register'

export interface PwaUpdateState {
  /** A new service worker is installed and waiting. */
  readonly waiting: boolean
  /** The user tapped Update and activation is in progress (the page reloads when it succeeds). */
  readonly applying: boolean
  /** The last tap could not be applied; the banner stays and the user may retry. */
  readonly failed: boolean
}

/** What the UI sees. Tests supply a fake driver to `createPwaUpdate`, never a real worker. */
export interface PwaUpdate {
  /** Stable snapshot (a new object only when something changed), usable with useSyncExternalStore. */
  getState(): PwaUpdateState
  subscribe(listener: () => void): () => void
  /** User-initiated: activate the waiting worker, then reload this tab once. */
  applyUpdate(): Promise<void>
  /** Ask the browser to look for a new worker. Never rejects; overlapping calls share one check. */
  checkForUpdate(): Promise<void>
}

export interface UpdateDriver {
  /** Begin registration; call `onWaiting` whenever a worker is (or becomes) waiting. */
  start(handlers: { onWaiting(): void; onCleared(): void }): void
  /** registration.update(). May reject (offline); callers ignore that. */
  check(): Promise<void>
  /** Send skip-waiting and resolve once this page's controller changed. Rejects on failure or timeout. */
  activate(): Promise<void>
}

export interface GuardStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const APPLY_GUARD_KEY = 'greeklish.pwa-update.apply-guard'
/** An apply-reload suppresses any further automatic apply for this long. */
export const APPLY_GUARD_WINDOW_MS = 30_000
/** How long a launch waits for a waiting worker to take over before it renders anyway. */
export const LAUNCH_TIMEOUT_MS = 1500
export const CHECK_INTERVAL_MS = 45 * 60 * 1000
export const SKIP_WAITING_MESSAGE = { type: 'SKIP_WAITING' } as const

const sessionStorageOrUndefined = (): GuardStorage | undefined => {
  try { return typeof sessionStorage === 'undefined' ? undefined : sessionStorage } catch { return undefined }
}

function guardActive(storage: GuardStorage | undefined, now: number): boolean {
  try {
    const raw = storage?.getItem(APPLY_GUARD_KEY)
    if (raw == null) return false
    const at = Number(raw)
    return Number.isFinite(at) && Math.abs(now - at) < APPLY_GUARD_WINDOW_MS
  } catch { return false }
}

function writeGuard(storage: GuardStorage | undefined, now: number): boolean {
  try {
    if (!storage) return false
    storage.setItem(APPLY_GUARD_KEY, String(now))
    return true
  } catch { return false }
}

export interface PwaUpdateOptions {
  readonly reload?: () => void
  readonly storage?: GuardStorage
  readonly now?: () => number
  readonly intervalMs?: number
  readonly document?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
}

export interface PwaUpdateController extends PwaUpdate {
  /** Check now, on becoming visible and on an interval. Returns a stop function. Idempotent. */
  start(): () => void
}

export function createPwaUpdate(driver: UpdateDriver, options: PwaUpdateOptions = {}): PwaUpdateController {
  const reload = options.reload ?? (() => window.location.reload())
  const storage = options.storage ?? sessionStorageOrUndefined()
  const now = options.now ?? Date.now
  const doc = options.document ?? (typeof document === 'undefined' ? undefined : document)
  const listeners = new Set<() => void>()
  let state: PwaUpdateState = { waiting: false, applying: false, failed: false }
  let checking: Promise<void> | undefined
  let stop: (() => void) | undefined

  const set = (patch: Partial<PwaUpdateState>) => {
    const next = { ...state, ...patch }
    if (next.waiting === state.waiting && next.applying === state.applying && next.failed === state.failed) return
    state = next
    listeners.forEach(listener => listener())
  }

  const checkForUpdate = (): Promise<void> => {
    // One check at a time; offline or any failure is ignored.
    if (!checking) {
      let started: Promise<void>
      try { started = Promise.resolve(driver.check()) } catch (error) { started = Promise.reject(error) }
      checking = started.catch(() => undefined).then(() => { checking = undefined })
    }
    return checking
  }

  const applyUpdate = async () => {
    if (!state.waiting || state.applying) return
    set({ applying: true, failed: false })
    try {
      await driver.activate()
    } catch {
      set({ applying: false, failed: true })
      return
    }
    writeGuard(storage, now())
    reload() // applying stays true: the page is going away, so a second tap cannot start a second apply
  }

  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    applyUpdate,
    checkForUpdate,
    start() {
      if (stop) return stop
      driver.start({
        // A newer worker replacing a waiting one reports waiting again: still a single flag, a single banner.
        onWaiting: () => set({ waiting: true }),
        onCleared: () => { if (!state.applying) set({ waiting: false, failed: false }) },
      })
      void checkForUpdate()
      const onVisible = () => { if (doc?.visibilityState === 'visible') void checkForUpdate() }
      doc?.addEventListener('visibilitychange', onVisible)
      const timer = setInterval(() => { void checkForUpdate() }, options.intervalMs ?? CHECK_INTERVAL_MS)
      stop = () => {
        clearInterval(timer)
        doc?.removeEventListener('visibilitychange', onVisible)
        stop = undefined
      }
      return stop
    },
  }
}

// ---- Launch-time apply -----------------------------------------------------------------------------------------

export interface ServiceWorkerContainerLike {
  readonly controller: unknown
  getRegistration(scope?: string): Promise<{ readonly waiting: { postMessage(message: unknown): void } | null } | undefined>
  addEventListener(type: 'controllerchange', listener: () => void): void
  removeEventListener(type: 'controllerchange', listener: () => void): void
}

export type LaunchResult = 'reloading' | 'unsupported' | 'first-install' | 'guarded' | 'none-waiting' | 'timeout' | 'error'

export interface LaunchOptions {
  readonly container?: ServiceWorkerContainerLike | null
  readonly storage?: GuardStorage
  readonly now?: () => number
  readonly reload?: () => void
  readonly timeoutMs?: number
  readonly scope?: string
}

/**
 * Called at module startup, before the first render. If a worker is already waiting (and this is not the first
 * install), activate it and reload once so the new assets are used. Resolves 'reloading' only when the reload was
 * triggered (the caller must then not render). Every other outcome means: render normally. The wait is bounded;
 * on timeout or error the banner (from the update driver) is the fallback. Returns synchronously when the answer
 * needs no service-worker lookup so an unsupported browser or a first install paints at once.
 */
export function applyWaitingUpdateAtLaunch(options: LaunchOptions = {}): LaunchResult | Promise<LaunchResult> {
  const container = options.container !== undefined ? options.container
    : typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null
  if (!container) return 'unsupported'
  if (!container.controller) return 'first-install' // nothing to replace on the very first install
  const storage = options.storage ?? sessionStorageOrUndefined()
  const now = options.now ?? Date.now
  if (guardActive(storage, now())) return 'guarded'

  const reload = options.reload ?? (() => window.location.reload())
  const timeoutMs = options.timeoutMs ?? LAUNCH_TIMEOUT_MS
  let onChange: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const finish = new Promise<LaunchResult>(resolve => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
    onChange = () => resolve('reloading')
    container.addEventListener('controllerchange', onChange)
    container.getRegistration(options.scope ?? import.meta.env.BASE_URL).then(registration => {
      const waiting = registration?.waiting
      if (!waiting) { resolve('none-waiting'); return }
      // Without a writable guard an apply-reload could repeat, so leave the update to the banner.
      if (!writeGuard(storage, now())) { resolve('error'); return }
      waiting.postMessage(SKIP_WAITING_MESSAGE)
    }).catch(() => resolve('error'))
  })
  return finish.then(result => {
    clearTimeout(timer)
    if (onChange) container.removeEventListener('controllerchange', onChange)
    if (result === 'reloading') reload()
    return result
  })
}

// ---- Real implementation (wraps virtual:pwa-register / workbox-window) --------------------------------------------

const TAP_ACTIVATE_TIMEOUT_MS = 8000

export function createServiceWorkerDriver(): UpdateDriver {
  let registration: ServiceWorkerRegistration | undefined
  let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined
  let registered: Promise<void> = Promise.resolve()
  let handlers: { onWaiting(): void; onCleared(): void } | undefined
  let activating = false
  return {
    start(next) {
      if (import.meta.env.DEV || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
      handlers = next
      registered = new Promise<void>(resolve => {
        try {
          updateSW = registerSW({
            immediate: true,
            onNeedRefresh: () => next.onWaiting(),
            // The plugin would reload every tab that saw the update; reloading is done by createPwaUpdate in the tapping tab only.
            onNeedReload: () => undefined,
            onRegisteredSW: (_url, r) => { registration = r; resolve() },
            onRegisterError: () => resolve(),
          })
        } catch { resolve() }
      })
      // Another tab applied the update: nothing is waiting any more. This tab is not reloaded.
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!activating) next.onCleared() })
    },
    async check() {
      await registered
      await registration?.update()
    },
    async activate() {
      await registered
      if (!updateSW || !registration?.waiting) { handlers?.onCleared(); throw new Error('No waiting service worker') }
      activating = true
      let onChange: (() => void) | undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const changed = new Promise<void>((resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Service worker did not take control')), TAP_ACTIVATE_TIMEOUT_MS)
          onChange = () => resolve()
          navigator.serviceWorker.addEventListener('controllerchange', onChange)
        })
        await updateSW(true) // posts SKIP_WAITING; the plugin's own reload is disabled above
        await changed
      } finally {
        clearTimeout(timer)
        if (onChange) navigator.serviceWorker.removeEventListener('controllerchange', onChange)
        activating = false
      }
    },
  }
}

let defaultUpdate: PwaUpdateController | undefined
/** The real implementation, created on first use so importing this module has no side effects. */
export function getDefaultPwaUpdate(): PwaUpdateController {
  defaultUpdate ??= createPwaUpdate(createServiceWorkerDriver())
  return defaultUpdate
}
