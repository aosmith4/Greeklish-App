/**
 * Keeps a review's action bar (Submit answer, Next) above an iPhone's on-screen keyboard.
 *
 * When the keyboard opens, iOS keeps the layout viewport, which `position: fixed` places things in, at full height and
 * shows only the part above the keyboard (the visual viewport), so a bar fixed to the bottom ends up behind the
 * keyboard. Android shrinks the layout viewport instead (`interactive-widget=resizes-content`), so there the gap is 0
 * and nothing moves.
 */

export interface VisualViewportLike {
  readonly height: number
  readonly offsetTop: number
  readonly scale: number
}

/**
 * How far the bottom of what is visible sits above the bottom of the layout viewport, in CSS pixels: the keyboard's
 * height on an iPhone, 0 when no keyboard covers the page. Pinch zoom also shrinks the visual viewport, so only an
 * unzoomed page counts.
 */
export function keyboardInset(layoutHeight: number, viewport: VisualViewportLike): number {
  if (Math.abs(viewport.scale - 1) > 0.01) return 0
  const inset = layoutHeight - (viewport.offsetTop + viewport.height)
  return inset >= 1 ? Math.round(inset) : 0
}

/**
 * Keeps `--keyboard-inset` on the root element at `keyboardInset`, and `data-keyboard="open"` while it is above 0, as
 * the visual viewport changes. Returns a function that stops watching. Does nothing without `visualViewport`.
 */
export function watchKeyboardInset(win: Window = window): () => void {
  const viewport = win.visualViewport
  if (!viewport) return () => {}
  const root = win.document.documentElement
  let frame = 0
  const update = () => {
    frame = 0
    const inset = keyboardInset(root.clientHeight, viewport)
    root.style.setProperty('--keyboard-inset', `${inset}px`)
    if (inset > 0) root.dataset.keyboard = 'open'
    else delete root.dataset.keyboard
  }
  // iOS sends a burst of these while the keyboard opens and while the page scrolls under it: one update a frame.
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(update) }
  update()
  viewport.addEventListener('resize', schedule)
  viewport.addEventListener('scroll', schedule)
  return () => {
    viewport.removeEventListener('resize', schedule)
    viewport.removeEventListener('scroll', schedule)
    if (frame) win.cancelAnimationFrame(frame)
  }
}
