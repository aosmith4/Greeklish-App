import { accentWord } from '../accent'
import type { ReviewPrompt } from '../reviewEngine'
import { meaningOf } from '../spelling'
import { formLabelLong } from '../vocab/hints'
import { Feedback, NextButton } from './ActionBar'
import { GrammarLabel, PromptLine } from './controls'
import type { Feedback as FeedbackState } from './types'

interface AccentReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  /** Counts the wrong answer on screen as correct; absent when it cannot be. */
  countAsCorrect?: () => void
}

/** Up to five syllables in one row; longer words in two rows, so each button stays a comfortable size on a phone. */
const columnsFor = (count: number) => (count <= 5 ? count : Math.ceil(count / 2))

/**
 * One Accent prompt: a form with one word's accent removed, its meaning, and for forms other than the dictionary form
 * its grammar label, since the stress can move between forms. The word itself is the control: its syllables are the
 * buttons, in place, so it is shown once. After an answer they spell the word with its accent, the right syllable
 * marked; only one is ever right (see `accentTargets`).
 */
export function AccentReview({ prompt, feedback, choose, next, countAsCorrect }: AccentReviewProps) {
  const accepted = new Set(prompt.acceptedAnswers)
  const { entry } = prompt
  const buttons = prompt.answerRows?.[0]?.buttons ?? []
  const word = accentWord(prompt.promptText, entry.greek, buttons.map(button => button.label))
  const syllableButton = (button: { value: string; label: string }, index: number, inline: boolean) => {
    const correct = accepted.has(button.value)
    return (
      <button
        type="button"
        key={button.value}
        className={`${inline ? 'syllable' : 'choice'} answer-button ${feedback && correct ? 'correct' : ''} ${feedback?.selected === button.value && !correct ? 'incorrect' : ''}`}
        disabled={Boolean(feedback)}
        onClick={() => choose({ text: button.value, isCorrect: correct })}
      >{feedback && word ? word.accented[index] : button.label}</button>
    )
  }
  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">Accent</p>
        {/* No speaker before the answer: hearing the word gives the stress away. After it, the word can be heard. */}
        <PromptLine speak={feedback ? entry.greek : undefined}>
          {word ? (
            <h2 id="review-title" className="prompt-text accent-word" lang="el">
              {word.before}
              <span className="syllables" role="group" aria-label="Syllables">{buttons.map((button, index) => syllableButton(button, index, true))}</span>
              {word.after}
            </h2>
          ) : <h2 id="review-title" className="prompt-text" lang="el">{feedback ? entry.greek : prompt.promptText}</h2>}
        </PromptLine>
        <p className="spelling-meaning">
          {meaningOf(entry)}
          {prompt.hint && <> · <GrammarLabel key={prompt.attempt} short={prompt.hint} long={formLabelLong(entry.features, entry.pos)} /></>}
        </p>
        <p className="articles-question">{word ? 'Tap the syllable that takes the accent.' : 'Which syllable takes the accent?'}</p>
        {!word && (
          <div className="answer-rows" lang="el">
            <div className="answer-row" role="group" aria-label="Syllables">
              <div className="answer-buttons" style={{ gridTemplateColumns: `repeat(${columnsFor(buttons.length)}, minmax(0, 1fr))` }}>
                {buttons.map((button, index) => syllableButton(button, index, false))}
              </div>
            </div>
          </div>
        )}
        {feedback && (
          <Feedback correct={feedback.correct} counted={feedback.counted} countAsCorrect={countAsCorrect}>
            {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang="el">{entry.greek}</span></span>}
            {entry.wordGreek !== entry.greek && <span className="feedback-form"> From <span lang="el">{entry.wordGreek}</span></span>}
          </Feedback>
        )}
      </section>
      {feedback && <NextButton onNext={next} />}
    </>
  )
}
