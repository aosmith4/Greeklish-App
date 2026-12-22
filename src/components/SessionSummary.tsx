import { answeredCount, type ActiveReview } from '../activeReview'
import { describeChapters, inChapters, type VocabularyFilterOptions } from '../selection'
import type { VocabularyEntry } from '../vocabulary'
import { ActionBar } from './ActionBar'
import { describeForm } from './describeForm'
import { activities } from './types'

interface SessionSummaryProps {
  /** The review that has just ended, on its last answered prompt. */
  done: ActiveReview
  entries: readonly VocabularyEntry[]
  options: VocabularyFilterOptions
  /** Starts a review of the forms missed in `done`. */
  practiseMissed: () => void
  /** Starts a new review with the current Study choices. */
  startAnother: () => void
  study: () => void
}

/**
 * The end of a review, after its last prompt or End review: how many prompts were right first time, and the forms missed, which can be
 * practised again in one tap. The review is no longer saved, so this screen is not restored after a reload.
 */
export function SessionSummary({ done, entries, options, practiseMissed, startAnother, study }: SessionSummaryProps) {
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  const missed = done.results.missed.map(id => byId.get(id)).filter((entry): entry is VocabularyEntry => entry !== undefined)
  const activity = activities.find(item => item.value === (done.selection.activity ?? 'recall'))?.label ?? ''
  const answered = answeredCount(done)
  return (
    <>
      <section className="card review-card summary-card" aria-labelledby="summary-title">
        <h2 id="summary-title" className="summary-score">
          {done.results.correct} of {answered}
          <small>right first time</small>
        </h2>
        <p className="summary-setup">{activity} in {inChapters(describeChapters(done.selection.selectedChapters, options))}</p>
        {missed.length > 0 ? (
          <>
            <h3 className="summary-heading">Missed</h3>
            <ul className="missed-list">
              {missed.map(entry => {
                const { greek, detail } = describeForm(entry)
                return <li key={entry.id}><span lang="el" className="missed-greek">{greek}</span><span className="missed-detail">{detail}</span></li>
              })}
            </ul>
          </>
        ) : <p className="summary-none">Nothing missed.</p>}
      </section>
      <ActionBar>
        {missed.length > 0
          ? <button type="button" className="primary-action" autoFocus onClick={practiseMissed}>{missed.length === 1 ? 'Practise this one again' : `Practise these ${missed.length} again`}</button>
          : <button type="button" className="primary-action" autoFocus onClick={startAnother}>Start another</button>}
        <button type="button" className="secondary-action" onClick={study}>Back to Study</button>
      </ActionBar>
    </>
  )
}
