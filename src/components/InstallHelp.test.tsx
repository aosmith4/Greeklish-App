import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { InstallHelp, useInstallPrompt, type BeforeInstallPromptEvent } from './InstallHelp'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mounted: HTMLElement[] = []
function render(node: React.ReactElement) {
  const container = document.createElement('div')
  document.body.append(container)
  mounted.push(container)
  act(() => { createRoot(container).render(node) })
  return container
}
afterEach(() => { mounted.splice(0).forEach(c => c.remove()) })

const fakeEvent = () => Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => undefined), userChoice: Promise.resolve({ outcome: 'accepted' as const }) }) as unknown as BeforeInstallPromptEvent

describe('InstallHelp', () => {
  test('shows the iOS Share → Add to Home Screen steps', () => {
    const c = render(<InstallHelp environment={{ ios: true, standalone: false }} />)
    expect(c.textContent).toContain('Share')
    expect(c.textContent).toContain('Add to Home Screen')
    expect(c.textContent).not.toContain('Install app')
  })

  test('shows the Android button only once the event was captured, and uses it', async () => {
    const without = render(<InstallHelp environment={{ ios: false, standalone: false }} />)
    expect(without.innerHTML).toBe('')
    const event = fakeEvent()
    const onUsed = vi.fn()
    const c = render(<InstallHelp environment={{ ios: false, standalone: false }} promptEvent={event} onPromptUsed={onUsed} />)
    const button = [...c.querySelectorAll('button')].find(b => b.textContent === 'Install app')
    expect(button).toBeTruthy()
    await act(async () => { button?.click() })
    expect(event.prompt).toHaveBeenCalled()
    expect(onUsed).toHaveBeenCalled()
  })

  test('is hidden in standalone mode on both platforms', () => {
    expect(render(<InstallHelp environment={{ ios: true, standalone: true }} />).innerHTML).toBe('')
    expect(render(<InstallHelp environment={{ ios: false, standalone: true }} promptEvent={fakeEvent()} />).innerHTML).toBe('')
  })

  test('can be dismissed', () => {
    const c = render(<InstallHelp environment={{ ios: true, standalone: false }} />)
    act(() => { [...c.querySelectorAll('button')].find(b => b.textContent === 'Dismiss')?.click() })
    expect(c.innerHTML).toBe('')
  })

  test('useInstallPrompt captures beforeinstallprompt and prevents the default mini-infobar', () => {
    let seen: BeforeInstallPromptEvent | undefined
    function Probe() { seen = useInstallPrompt().event; return null }
    render(<Probe />)
    const event = fakeEvent()
    act(() => { window.dispatchEvent(event) })
    expect(seen).toBe(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
