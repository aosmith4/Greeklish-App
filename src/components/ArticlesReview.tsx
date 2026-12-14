import type { ReviewPrompt } from '../reviewEngine'
import type { Feedback } from './types'

interface ArticlesReviewProps {
  prompt: ReviewPrompt
  feedback?: Feedback
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
}

/**
 * One Articles & pronouns prompt: a noun or verb form alone, and fixed rows of article or pronoun buttons that
 * stay in the same place for the whole review. Every button whose answer fits the spelling is correct.
 */
export function ArticlesReview({ prompt, feedback, choose, next }: ArticlesReviewProps) {
  const verb = prompt.entry.pos === 'verb'
  const accepted = new Set(prompt.acceptedAnswers)
  const readings = prompt.readings ?? []
  const meaning = verb ? prompt.entry.english : prompt.entry.wordEnglish
  return (
    <section className="card review-card" aria-labelledby="review-title">
      <p className="eyebrow">Articles &amp; pronouns</p>
      <h2 id="review-title" className="prompt-text" lang="el">{prompt.promptText}</h2>
      <p className="articles-question">{verb ? 'Which pronoun goes with it?' : 'Which article goes with it?'}</p>
      <div className="answer-rows" lang="el">
        {prompt.answerRows?.map(row => (
          <div className="answer-row" role="group" aria-label={row.label} key={row.label}>
            <span className="answer-row-label" lang="en" aria-hidden="true">{row.label}</span>
            <div className={row.buttons.length <= 3 ? 'answer-buttons few' : 'answer-buttons'}>
              {row.buttons.map(button => {
                const correct = accepted.has(button.value)
                return (
                  <button
                    type="button"
                    key={button.value}
                    className={`choice answer-button ${button.label.length > 5 ? 'long' : ''} ${feedback && correct ? 'correct' : ''} ${feedback?.selected === button.value && !correct ? 'incorrect' : ''}`}
                    disabled={Boolean(feedback)}
                    aria-label={button.label === button.value ? undefined : button.value}
                    onClick={() => choose({ text: button.value, isCorrect: correct })}
                  >{button.label}</button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {feedback && (
        <div className={feedback.correct ? 'feedback correct-feedback' : 'feedback incorrect-feedback'} role="status">
          <strong className="feedback-verdict">{feedback.correct ? 'Correct!' : 'Not quite.'}</strong>
          {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang="el">{prompt.acceptedAnswers.join(' or ')}</span></span>}
          <span className="feedback-form" lang="el"> {readings.map(reading => reading.label ? `${reading.phrase}, ${reading.label}` : reading.phrase).join(' · ')}</span>
          <span className="feedback-alternatives"> Meaning: {meaning}</span>
          <button className="primary-action" onClick={next} autoFocus>Next</button>
        </div>
      )}
    </section>
  )
}
