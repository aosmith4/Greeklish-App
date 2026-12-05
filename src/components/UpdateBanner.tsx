import type { PwaUpdateState } from '../pwaUpdate'

export const REVIEW_UPDATE_NOTE = 'Updating reloads the app; an unsent typed answer is not kept.'

interface UpdateBannerProps {
  state: PwaUpdateState
  /** A review is on screen: show the one fixed reload note. */
  inReview: boolean
  onUpdate: () => void
}

/** Non-blocking, in normal flow under the header. Never moves focus; the button is an ordinary focusable control. */
export function UpdateBanner({ state, inReview, onUpdate }: UpdateBannerProps) {
  if (!state.waiting) return null
  return (
    <div className="update-banner" role="status" aria-live="polite">
      <div className="update-text">
        <strong>Update ready</strong>
        <span> A new version of the app is available.</span>
        {inReview && <p className="update-note">{REVIEW_UPDATE_NOTE}</p>}
        {state.failed && <p className="update-note">The update could not be applied. Try again.</p>}
      </div>
      <button type="button" className="update-button" onClick={onUpdate} disabled={state.applying}>{state.applying ? 'Updating…' : 'Update now'}</button>
    </div>
  )
}
