import { afterEach, describe, expect, it } from 'vitest'
import { keyboardInset, watchKeyboardInset } from './keyboardInset'

describe('keyboardInset', () => {
  it('is the height an iPhone keyboard covers, and 0 without one', () => {
    // iPhone 15 Home Screen app: a 793px layout viewport, 452px of it visible above the keyboard.
    expect(keyboardInset(793, { height: 452, offsetTop: 0, scale: 1 })).toBe(341)
    expect(keyboardInset(793, { height: 793, offsetTop: 0, scale: 1 })).toBe(0)
  })

  it('counts the part of the page iOS has scrolled up out of sight', () => {
    expect(keyboardInset(793, { height: 452, offsetTop: 75, scale: 1 })).toBe(266)
  })

  it('stays 0 on Android, where the keyboard shrinks the layout viewport too', () => {
    expect(keyboardInset(452, { height: 452, offsetTop: 0, scale: 1 })).toBe(0)
  })

  it('ignores pinch zoom and rounding', () => {
    expect(keyboardInset(793, { height: 396.5, offsetTop: 120, scale: 2 })).toBe(0)
    expect(keyboardInset(793, { height: 792.6, offsetTop: 0, scale: 1 })).toBe(0)
  })
})

describe('watchKeyboardInset', () => {
  const root = document.documentElement
  let stop = () => {}
  afterEach(() => {
    stop()
    Reflect.deleteProperty(root, 'clientHeight')
    root.style.removeProperty('--keyboard-inset')
    delete root.dataset.keyboard
  })

  function fakeWindow(layoutHeight: number) {
    const viewport = Object.assign(new EventTarget(), { height: layoutHeight, offsetTop: 0, scale: 1 })
    const frames: FrameRequestCallback[] = []
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: layoutHeight })
    const win = {
      visualViewport: viewport,
      document,
      requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
      cancelAnimationFrame: () => {},
    } as unknown as Window
    const flush = () => frames.splice(0).forEach((callback) => callback(0))
    return { win, viewport, frames, flush }
  }

  it('sets --keyboard-inset and data-keyboard as the keyboard opens and closes, once a frame', () => {
    const { win, viewport, frames, flush } = fakeWindow(793)
    stop = watchKeyboardInset(win)
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('0px')
    expect(root.dataset.keyboard).toBeUndefined()

    viewport.height = 452
    viewport.dispatchEvent(new Event('resize'))
    viewport.offsetTop = 40
    viewport.dispatchEvent(new Event('scroll'))
    expect(frames).toHaveLength(1)
    flush()
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('301px')
    expect(root.dataset.keyboard).toBe('open')

    viewport.height = 793
    viewport.offsetTop = 0
    viewport.dispatchEvent(new Event('resize'))
    flush()
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('0px')
    expect(root.dataset.keyboard).toBeUndefined()
  })

  it('stops listening when stopped, and does nothing without a visual viewport', () => {
    const { win, viewport, frames } = fakeWindow(793)
    watchKeyboardInset(win)()
    viewport.height = 452
    viewport.dispatchEvent(new Event('resize'))
    expect(frames).toHaveLength(0)

    expect(() => watchKeyboardInset({ document } as unknown as Window)()).not.toThrow()
  })
})
