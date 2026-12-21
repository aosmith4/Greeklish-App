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
 *
 * A wrong answer offers Count as correct when `countAsCorrect` is given, for an answer that was right but not in the
 * list, or a mistaken tap. Once used (`counted`), the verdict says so and the details stay, so the learner still sees
 * what was expected.
 */
export function Feedback({ correct, counted = false, countAsCorrect, children }: { correct: boolean; counted?: boolean; countAsCorrect?: () => void; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // jsdom has no scrollIntoView.
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  const right = correct || counted
  return (
    <div ref={box} className={right ? 'feedback correct-feedback' : 'feedback incorrect-feedback'} role="status">
      <strong className="feedback-verdict">{counted ? 'Counted as correct.' : correct ? 'Correct!' : 'Not quite.'}</strong>
      {children}
      {!right && countAsCorrect && (
        <button
          type="button"
          className="text-action count-correct"
          // A tap must not take focus from a typed answer's field, which keeps the phone's keyboard up.
          onPointerDown={event => event.preventDefault()}
          onClick={event => {
            // From the keyboard, focus goes on to Next, since this button is about to go.
            const fromKeyboard = document.activeElement === event.currentTarget
            countAsCorrect()
            if (fromKeyboard) setTimeout(() => document.querySelector<HTMLElement>('.action-bar .primary-action')?.focus())
          }}
        >Count as correct</button>
      )}
    </div>
  )
}
