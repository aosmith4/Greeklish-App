import type { ReviewPrompt } from '../reviewEngine'
import { meaningOf } from '../spelling'
import { formLabelLong } from '../vocab/hints'
import { Feedback, NextButton } from './ActionBar'
import type { Feedback as FeedbackState } from './types'

interface AccentReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
}

/** Up to five syllables in one row; longer words in two rows, so each button stays a comfortable size on a phone. */
const columnsFor = (count: number) => (count <= 5 ? count : Math.ceil(count / 2))

/**
 * One Accent prompt: a form with one word's accent removed, its meaning, and for forms other than the dictionary form
 * its grammar label, since the stress can move between forms. The learner taps the syllable that takes the accent;
 * only one is ever right (see `accentTargets`). After an answer the form is shown with its accent.
 */
export function AccentReview({ prompt, feedback, choose, next }: AccentReviewProps) {
  const accepted = new Set(prompt.acceptedAnswers)
  const { entry } = prompt
  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">Accent</p>
        <h2 id="review-title" className="prompt-text" lang="el">{feedback ? entry.greek : prompt.promptText}</h2>
        <p className="spelling-meaning">
          {meaningOf(entry)}
          {prompt.hint && <> · <abbr title={formLabelLong(entry.features, entry.pos)}>{prompt.hint}</abbr></>}
        </p>
        <p className="articles-question">Which syllable takes the accent?</p>
        <div className="answer-rows" lang="el">
          {prompt.answerRows?.map(row => (
            <div className="answer-row" role="group" aria-label={row.label} key={row.label}>
              <div className="answer-buttons" style={{ gridTemplateColumns: `repeat(${columnsFor(row.buttons.length)}, minmax(0, 1fr))` }}>
                {row.buttons.map(button => {
                  const correct = accepted.has(button.value)
                  return (
                    <button
                      type="button"
                      key={button.value}
                      className={`choice answer-button ${feedback && correct ? 'correct' : ''} ${feedback?.selected === button.value && !correct ? 'incorrect' : ''}`}
                      disabled={Boolean(feedback)}
                      onClick={() => choose({ text: button.value, isCorrect: correct })}
                    >{button.label}</button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        {feedback && (
          <Feedback correct={feedback.correct}>
            {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang="el">{entry.greek}</span></span>}
            {entry.wordGreek !== entry.greek && <span className="feedback-form"> From <span lang="el">{entry.wordGreek}</span></span>}
          </Feedback>
        )}
      </section>
      {feedback && <NextButton onNext={next} />}
    </>
  )
}
