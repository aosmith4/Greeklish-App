import type { ReviewPrompt } from '../reviewEngine'
import type { Feedback } from './types'

interface ReviewProps {
  prompt: ReviewPrompt
  feedback?: Feedback
  answer: string
  hintSeen: boolean
  setAnswer: (answer: string) => void
  onHint: () => void
  submit: () => void
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  exercises: () => void
}

export function Review({ prompt, feedback, answer, hintSeen, setAnswer, onHint, submit, choose, next, exercises }: ReviewProps) {
  const choice = prompt.challengeLevel === 'multiple-choice'
  const unavailable = choice && prompt.multipleChoice?.status === 'unavailable'
  const greek = !choice && prompt.requiredAnswerLanguage === 'Greek'
  return (
    <section className="card review-card" aria-labelledby="review-title">
      <button className="back-button" onClick={exercises}>← Exercises</button>
      <p className="eyebrow">{prompt.challengeLevel.replace('-', ' ')}</p>
      <h2 id="review-title">{prompt.promptText}</h2>
      <p className="answer-language">Answer in: <strong>{prompt.requiredAnswerLanguage}</strong></p>
      {unavailable ? (
        <>
          <p className="empty-state" role="status">Multiple choice is not available for this prompt because there are not enough distinct options in this selection.</p>
          <button className="primary-action" onClick={exercises}>Change challenge level</button>
        </>
      ) : choice && prompt.multipleChoice?.status === 'available' ? (
        <div className="choices">
          {prompt.multipleChoice.choices.map(c => (
            <button
              key={c.text}
              className={`choice ${feedback && c.isCorrect ? 'correct' : ''} ${feedback?.selected === c.text && !c.isCorrect ? 'incorrect' : ''}`}
              disabled={Boolean(feedback)}
              onClick={() => choose(c)}
            >{c.text}</button>
          ))}
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (!feedback) submit() }}>
          <label className="field-label" htmlFor="typed-answer">
            Your answer
            <input id="typed-answer" value={answer} disabled={Boolean(feedback)} lang={greek ? 'el' : undefined} inputMode="text" onFocus={greek ? onHint : undefined} onChange={e => setAnswer(e.target.value)} autoComplete="off" />
          </label>
          {greek && !hintSeen && <p className="keyboard-hint">Switch to your Greek keyboard to enter Greek letters.</p>}
          <button className="primary-action" type="submit" disabled={Boolean(feedback) || !answer.trim()}>Submit answer</button>
        </form>
      )}
      {feedback && (
        <div className={feedback.correct ? 'feedback correct-feedback' : 'feedback incorrect-feedback'} role="status">
          <strong>{feedback.correct ? 'Correct!' : 'Not quite.'}</strong>
          {!feedback.correct && <span> Expected answer: {prompt.expectedAnswer}</span>}
          <button className="primary-action" onClick={next}>Next</button>
        </div>
      )}
    </section>
  )
}
