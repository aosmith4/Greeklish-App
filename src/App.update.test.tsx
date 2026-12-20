import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { settle, stored, storedVocabulary } from './test/database'
import { chooseOption } from './test/ui'
import { REVIEW_UPDATE_NOTE } from './components/UpdateBanner'
import { LOCAL_STATE_KEYS, type StorageLike } from './localState'
import { vocabFetcher } from './test/vocabFixture'
import { createFakeUpdate, type FakeUpdate } from './test/pwaFakes'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const rows = ['hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One', 'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two', 'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three']
const fetcher = vocabFetcher(rows)
let sequence = 0
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }
const base = { now: () => new Date('2026-02-03T04:05:06.000Z'), createSessionId: () => `update-session-${++sequence}` }

async function mount(storage: StorageLike, fake: FakeUpdate): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher, now: () => new Date('2026-02-03T04:05:06.000Z') }} random={makeRandom()} pwaUpdate={fake.update} {...base} />) })
  await settle()
  return { root, container }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text) as HTMLButtonElement | undefined
const click = async (container: HTMLElement, text: string) => { const b = button(container, text); if (!b) throw new Error(`no button ${text}`); await act(async () => { b.click() }) }
const banners = (container: HTMLElement) => container.querySelectorAll('.update-banner')

afterEach(() => document.body.replaceChildren())

describe('update-ready banner', () => {
  test('(a) no banner when nothing is waiting', async () => {
    const { container } = await mount(new MemoryStorage(), createFakeUpdate())
    expect(banners(container)).toHaveLength(0)
    expect(button(container, 'Update now')).toBeUndefined()
  })

  test('(b) a waiting worker shows the banner directly under the header, without moving focus', async () => {
    const fake = createFakeUpdate()
    const { container } = await mount(new MemoryStorage(), fake)
    const focused = document.activeElement
    await act(async () => { fake.reportWaiting() })
    expect(banners(container)).toHaveLength(1)
    expect(container.querySelector('header.site-header')!.nextElementSibling).toBe(container.querySelector('.update-banner'))
    expect(document.activeElement).toBe(focused)
  })

  test('(c) tapping Update activates exactly once and reloads exactly once', async () => {
    const fake = createFakeUpdate()
    const { container } = await mount(new MemoryStorage(), fake)
    await act(async () => { fake.reportWaiting() })
    await click(container, 'Update now')
    await click(container, 'Updating…') // disabled while applying: a second tap does nothing
    expect(fake.driver.activate).toHaveBeenCalledTimes(1)
    expect(fake.reload).toHaveBeenCalledTimes(1)
  })

  test('a failed activation keeps the banner, explains, and allows a retry that then reloads once', async () => {
    let n = 0
    const fake = createFakeUpdate({ activate: async () => { if (++n === 1) throw new Error('nope') } })
    const { container } = await mount(new MemoryStorage(), fake)
    await act(async () => { fake.reportWaiting() })
    await click(container, 'Update now')
    expect(banners(container)).toHaveLength(1)
    expect(container.querySelector('.update-banner')!.textContent).toContain('could not be applied')
    expect(fake.reload).not.toHaveBeenCalled()
    await click(container, 'Update now')
    expect(fake.reload).toHaveBeenCalledTimes(1)
  })

  test('(e) with a review on screen a waiting worker only shows the banner; it never activates or reloads by itself', async () => {
    // The app launches and saves with real timers: fake ones would also stop the database (setImmediate).
    const fake = createFakeUpdate()
    const { container } = await mount(new MemoryStorage(), fake)
    await click(container, 'Start')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    try {
      expect(container.querySelector('#review-title')).not.toBeNull()
      await act(async () => { fake.reportWaiting() })
      await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60 * 1000) })
      expect(banners(container)).toHaveLength(1)
      expect(container.textContent).toContain(REVIEW_UPDATE_NOTE)
      expect(container.querySelector('#review-title')).not.toBeNull()
      expect(fake.driver.activate).not.toHaveBeenCalled()
      expect(fake.reload).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })

  test('(f) successive update events produce one banner', async () => {
    const fake = createFakeUpdate()
    const { container } = await mount(new MemoryStorage(), fake)
    await act(async () => { fake.reportWaiting() })
    await act(async () => { fake.reportWaiting() })
    await act(async () => { fake.reportWaiting() })
    expect(banners(container)).toHaveLength(1)
    expect(container.querySelectorAll('.update-banner button')).toHaveLength(1)
  })

  test('(h) accessibility: status role, polite live region, focusable real button with the 44px rule; the note appears only in review', async () => {
    const fake = createFakeUpdate()
    const { container } = await mount(new MemoryStorage(), fake)
    await act(async () => { fake.reportWaiting() })
    const banner = container.querySelector('.update-banner')!
    expect(banner.getAttribute('role')).toBe('status')
    expect(banner.getAttribute('aria-live')).toBe('polite')
    const update = button(container, 'Update now')!
    expect(update.tagName).toBe('BUTTON')
    expect(update.disabled).toBe(false)
    update.focus()
    expect(document.activeElement).toBe(update)
    expect(container.textContent).not.toContain(REVIEW_UPDATE_NOTE)
    await click(container, 'Statistics')
    expect(container.textContent).not.toContain(REVIEW_UPDATE_NOTE)
    await click(container, 'Study')
    await click(container, 'Start')
    expect(container.textContent).toContain(REVIEW_UPDATE_NOTE)
    await click(container, 'Pause')
    expect(container.textContent).not.toContain(REVIEW_UPDATE_NOTE)
  })

  test('the banner CSS is in normal flow (no fixed/sticky) and enforces 44px targets', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/styles.css', 'utf8')
    const rules = css.match(/\.update-[a-z-]+[^{]*\{[^}]*\}/g)!.join('\n')
    expect(rules).not.toMatch(/position\s*:\s*(fixed|sticky|absolute)/)
    expect(rules).toMatch(/\.update-button\s*\{[^}]*min-height:\s*44px/)
    expect(rules).toMatch(/\.update-button\s*\{[^}]*min-width:\s*44px/)
    expect(rules).toMatch(/\.update-button:focus-visible/)
  })

  test('(g) an update cycle (fake update, then remount) leaves settings, progress, saved session and vocabulary cache byte-identical', async () => {
    const storage = new MemoryStorage()
    const first = await mount(storage, createFakeUpdate())
    await chooseOption(first.container, 'Direction', 'greek-to-english') // writes settings
    await click(first.container, 'Start')
    await act(async () => { (first.container.querySelector('.choice') as HTMLButtonElement).click() }) // records one progress row, saves the session
    const snapshot = async () => {
      const { forms, session } = await stored()
      return [storage.getItem(LOCAL_STATE_KEYS.settings), JSON.stringify(forms), JSON.stringify(session), JSON.stringify(await storedVocabulary())]
    }
    const before = await snapshot()
    expect(before.every(value => typeof value === 'string' && value.length > 2)).toBe(true)

    const fake = createFakeUpdate()
    await unmount(first)
    const second = await mount(storage, fake)
    await act(async () => { fake.reportWaiting() })
    await click(second.container, 'Update now')
    expect(fake.reload).toHaveBeenCalledTimes(1)
    await unmount(second)
    const third = await mount(storage, createFakeUpdate()) // the reloaded app
    expect(await snapshot()).toEqual(before)
    expect(third.container.querySelector('#review-title')).not.toBeNull() // saved session still resumes
  })
})
