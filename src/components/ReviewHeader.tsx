/**
 * The header of a review, in place of the tabs: Pause, which goes to Study with the review saved (Study then offers
 * Resume), and how far the review has got, as "12 of 20" over a thin bar, or "12 answered" when it has no limit.
 */
export function ReviewHeader({ answered, limit, pause }: { answered: number; limit?: number; pause: () => void }) {
  return (
    <div className="review-header">
      <div className="review-header-row">
        <button type="button" className="pause-button" onClick={pause}>Pause</button>
        <span className="review-count">{limit ? `${answered} of ${limit}` : `${answered} answered`}</span>
      </div>
      {limit !== undefined && (
        <div className="review-progress" role="progressbar" aria-label="Prompts answered" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={answered}>
          <span style={{ width: `${Math.min(100, (answered / limit) * 100)}%` }} />
        </div>
      )}
    </div>
  )
}
