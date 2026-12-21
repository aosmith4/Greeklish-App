import type { ReviewPrompt } from '../reviewEngine'
import { GAP, meaningOf } from '../spelling'
import { formLabelLong } from '../vocab/hints'
import { Feedback, NextButton } from './ActionBar'
import { GrammarLabel, PromptLine } from './controls'
import type { Feedback as FeedbackState } from './types'

interface SpellingReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  /** Counts the wrong answer on screen as correct; absent when it cannot be. */
  countAsCorrect?: () => void
}

/**
 * One Spelling prompt: a form with one vowel sound left out ("κ_λός"), its meaning, and for forms other than the
 * dictionary form its grammar label, which decides the ending. The learner taps the letters that fill the gap; only
 * one button is ever right (see `spellingGaps`). After an answer the gap shows the right letters.
 */
export function SpellingReview({ prompt, feedback, choose, next, countAsCorrect }: SpellingReviewProps) {
  const [before, after] = prompt.promptText.split(GAP)
  const accepted = new Set(prompt.acceptedAnswers)
  const { entry } = prompt
  // After a wrong tap the gap keeps the letters tapped, struck through, beside the right ones.
  const tapped = feedback && !feedback.correct
    ? prompt.answerRows?.flatMap(row => row.buttons).find(button => button.value === feedback.selected)?.label
    : undefined
  const word = (filled: boolean) => (
    <>
      {before}
      <span className={filled ? 'spelling-gap filled' : 'spelling-gap'}>
        {filled ? <>{tapped && <del className="gap-wrong">{tapped}</del>}{prompt.expectedAnswer}</> : <span className="visually-hidden">gap</span>}
      </span>
      {after}
    </>
  )
  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">Spelling</p>
        {/* The whole word, gap filled: every spelling offered sounds the same, so hearing it gives nothing away. */}
        <PromptLine speak={entry.greek}>
          <h2 id="review-title" className="prompt-text" lang="el">{word(Boolean(feedback))}</h2>
        </PromptLine>
        <p className="spelling-meaning">
          {meaningOf(entry)}
          {prompt.hint && <> · <GrammarLabel key={prompt.attempt} short={prompt.hint} long={formLabelLong(entry.features, entry.pos)} /></>}
        </p>
        <p className="articles-question">Which letters fill the gap?</p>
        <div className="answer-rows" lang="el">
          {prompt.answerRows?.map(row => (
            <div className="answer-row" role="group" aria-label={row.label} key={row.label}>
              <span className="answer-row-label" lang="en" aria-hidden="true">{row.label}</span>
              <div className={row.buttons.length === 2 ? 'answer-buttons pair' : 'answer-buttons five'}>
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
          <Feedback correct={feedback.correct} counted={feedback.counted} countAsCorrect={countAsCorrect}>
            {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang="el">{prompt.expectedAnswer}</span></span>}
            <span className="feedback-form"> <span lang="el">{entry.greek}</span>{entry.wordGreek !== entry.greek && <>, from <span lang="el">{entry.wordGreek}</span></>}</span>
          </Feedback>
        )}
      </section>
      {feedback && <NextButton onNext={next} />}
    </>
  )
}
