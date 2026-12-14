import { useState } from 'react'
import type { HintPreference } from '../localState'
import type { ReviewPrompt } from '../reviewEngine'
import { definiteArticle } from '../vocab/grammar'
import { formLabel, formLabelLong } from '../vocab/hints'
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
  hintPreference?: HintPreference
}

/** Articles are shown only with nouns and adjectives; pronoun and preposition forms already include theirs. */
function withArticle(prompt: ReviewPrompt): string {
  const { entry } = prompt
  const article = entry.pos === 'noun' || entry.pos === 'adjective' ? definiteArticle(entry.features) : undefined
  return article ? `${article} ${entry.greek}` : entry.greek
}

const LEVEL_NAMES = { 'multiple-choice': 'Choices', 'loose-answer': 'Typing', 'strict-answer': 'Exact typing' } as const

export function Review({ prompt, feedback, answer, hintSeen, setAnswer, onHint, submit, choose, next, exercises, hintPreference = 'always' }: ReviewProps) {
  const [revealedFor, setRevealedFor] = useState<number>()
  const hintVisible = Boolean(prompt.hint) && (prompt.hintRequired || hintPreference === 'always' || revealedFor === prompt.attempt || Boolean(feedback))
  const choice = prompt.challengeLevel === 'multiple-choice'
  const unavailable = choice && prompt.multipleChoice?.status === 'unavailable'
  const greek = !choice && prompt.requiredAnswerLanguage === 'Greek'
  return (
    <section className="card review-card" aria-labelledby="review-title">
      <p className="eyebrow">{prompt.direction === 'greek-to-english' ? 'Greek to English' : 'English to Greek'} · {LEVEL_NAMES[prompt.challengeLevel]}</p>
      <h2 id="review-title" className="prompt-text" lang={prompt.direction === 'greek-to-english' ? 'el' : undefined}>{prompt.promptText}</h2>
      {prompt.hint && (hintVisible
        ? <p className="form-hint"><abbr title={formLabelLong(prompt.entry.features, prompt.entry.pos)}>{prompt.hint}</abbr></p>
        : <button type="button" className="hint-button" onClick={() => setRevealedFor(prompt.attempt)}>Show hint</button>)}
      {unavailable ? (
        <>
          <p className="empty-state" role="status">Multiple choice is not available for this prompt because there are not enough distinct options in this selection.</p>
          <button className="primary-action" onClick={exercises}>Change challenge level</button>
        </>
      ) : choice && prompt.multipleChoice?.status === 'available' ? (
        <div className="choices" lang={prompt.requiredAnswerLanguage === 'Greek' ? 'el' : undefined}>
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
            Your answer in {prompt.requiredAnswerLanguage}
            <input id="typed-answer" value={answer} disabled={Boolean(feedback)} lang={greek ? 'el' : undefined} inputMode="text" onFocus={greek ? onHint : undefined} onChange={e => setAnswer(e.target.value)} autoComplete="off" />
          </label>
          {greek && !hintSeen && <p className="keyboard-hint">Switch to your Greek keyboard to enter Greek letters.</p>}
          <button className="primary-action" type="submit" disabled={Boolean(feedback) || !answer.trim()}>Submit answer</button>
        </form>
      )}
      {feedback && (
        <div className={feedback.correct ? 'feedback correct-feedback' : 'feedback incorrect-feedback'} role="status">
          <strong className="feedback-verdict">{feedback.correct ? 'Correct!' : 'Not quite.'}</strong>
          {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang={prompt.requiredAnswerLanguage === 'Greek' ? 'el' : undefined}>{prompt.expectedAnswer}</span></span>}
          <span className="feedback-form" lang="el"> {withArticle(prompt)}{formLabel(prompt.entry.features, prompt.entry.pos) ? `, ${formLabel(prompt.entry.features, prompt.entry.pos)}` : ''}{prompt.entry.greek === prompt.entry.wordGreek ? '' : ` (from ${prompt.entry.wordGreek})`}</span>
          {prompt.alsoAccepted.length > 0 && <span className="feedback-alternatives" lang={prompt.requiredAnswerLanguage === 'Greek' ? 'el' : undefined}> Also accepted: {prompt.alsoAccepted.join(', ')}</span>}
          <button className="primary-action" onClick={next}>Next</button>
        </div>
      )}
    </section>
  )
}
