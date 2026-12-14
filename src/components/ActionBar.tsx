import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * How long after Next appears a tap on it is ignored. Check and Submit answer sit in the same place as Next, so the
 * second tap of a double tap on them would otherwise skip the feedback.
 */
const DOUBLE_TAP_MS = 350

/**
 * The one place for a review's next action, pinned to the bottom of the screen: Check, Submit answer and Next always
 * appear here, at the same size, so the thumb learns where to go. The review card leaves room for it.
 */
export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="action-bar">{children}</div>
}

/**
 * Next, in the action bar. It takes focus when it appears, so Enter or Space goes on, unless the review keeps focus
 * elsewhere (a typed answer keeps it in the field). A tap in its first moments is ignored; scripted clicks are not.
 */
export function NextButton({ onNext, autoFocus = true }: { onNext: () => void; autoFocus?: boolean }) {
  const [shownAt] = useState(() => performance.now())
  return (
    <ActionBar>
      <button
        type="button"
        className="primary-action"
        autoFocus={autoFocus}
        onClick={event => {
          if (event.nativeEvent.isTrusted && performance.now() - shownAt < DOUBLE_TAP_MS) return
          onNext()
        }}
      >Next</button>
    </ActionBar>
  )
}

/**
 * A review's feedback: the verdict in green or red, then the details in ordinary text. It is scrolled into view when it
 * appears, clear of the action bar (see scroll-padding in styles.css).
 */
export function Feedback({ correct, children }: { correct: boolean; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // jsdom has no scrollIntoView.
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  return (
    <div ref={box} className={correct ? 'feedback correct-feedback' : 'feedback incorrect-feedback'} role="status">
      <strong className="feedback-verdict">{correct ? 'Correct!' : 'Not quite.'}</strong>
      {children}
    </div>
  )
}
