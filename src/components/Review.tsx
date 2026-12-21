import { useRef, useState } from 'react'
import { missingPhraseArticle } from '../agreement'
import { diffAnswer, type DiffPart } from '../answerDiff'
import { missingArticle } from '../formBuilding'
import type { HintPreference } from '../localState'
import type { ReviewPrompt } from '../reviewEngine'
import { definiteArticle } from '../vocab/grammar'
import { formLabel, formLabelLong } from '../vocab/hints'
import { ActionBar, Feedback, NextButton } from './ActionBar'
import { useGreekVoice } from '../speech'
import { GrammarLabel, PromptLine, SpeakerButton } from './controls'
import type { Feedback as FeedbackState } from './types'

interface ReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  answer: string
  hintSeen: boolean
  setAnswer: (answer: string) => void
  onHint: () => void
  submit: () => void
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  /** Counts the wrong answer on screen as correct; absent when it cannot be. */
  countAsCorrect?: () => void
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

/** The letters of a typed answer, with those that differ marked: wrong or extra ones in `del`, the right ones in `ins`. */
function marked(parts: readonly DiffPart[], Tag: 'del' | 'ins') {
  return parts.map((part, index) => (part.changed ? <Tag key={index}>{part.text}</Tag> : part.text))
}

/** Form building: what the answer must include. Nouns need their article (the vocative has none); verbs may add a pronoun. */
function formInstruction(prompt: ReviewPrompt): string | undefined {
  const { entry } = prompt
  if (entry.pos === 'noun' && definiteArticle(entry.features)) return 'Give it with its article.'
  if (entry.pos === 'verb') return 'The pronoun is optional.'
  return undefined
}

export function Review({ prompt, feedback, answer, hintSeen, setAnswer, onHint, submit, choose, next, countAsCorrect, exercises, hintPreference = 'always' }: ReviewProps) {
  const [revealedFor, setRevealedFor] = useState<number>()
  // The typed answer field stays mounted, focused and read-only through feedback, so a phone keeps its keyboard up
  // from one prompt to the next: Enter, or a tap on Next, moves on without leaving the field.
  const field = useRef<HTMLInputElement>(null)
  const hintVisible = Boolean(prompt.hint) && (prompt.hintRequired || hintPreference === 'always' || revealedFor === prompt.attempt || Boolean(feedback))
  const choice = prompt.challengeLevel === 'multiple-choice'
  const unavailable = choice && prompt.multipleChoice?.status === 'unavailable'
  const greek = !choice && prompt.requiredAnswerLanguage === 'Greek'
  const agreement = prompt.activity === 'agreement'
  // Listening: the Greek is heard, not shown, until the answer is in.
  const listening = prompt.activity === 'listening'
  const voice = useGreekVoice()
  // Form building and Agreement are both answered in Greek with a grammar label that is the question.
  const forms = prompt.activity === 'forms' || agreement
  // What the answer must include, on a review's first few prompts: after that it is known, and a missing article is still explained.
  const instruction = prompt.attempt > 3 ? undefined : agreement ? 'Give the phrase: article, adjective, noun.' : forms ? formInstruction(prompt) : undefined
  // Agreement's adjective and noun on their own lines, so a long pair does not break mid-phrase: "καινούριος" / "+ το μουσείο".
  const [adjective, noun] = agreement ? prompt.promptText.split(' + ') : []
  const level = prompt.challengeLevel
  const noArticle = feedback && !feedback.correct && level !== 'multiple-choice' && (agreement
    ? missingPhraseArticle(answer, prompt.acceptedAnswers, level)
    : forms && missingArticle(answer, prompt.entry, level))
  // Activities that grade every letter mark the letters that differ: Form building and Agreement, and Exact typing.
  const diff = feedback && !feedback.correct && level !== 'multiple-choice' && (forms || level === 'strict-answer')
    ? diffAnswer(answer, prompt.acceptedAnswers, level)
    : undefined
  const answerLang = prompt.requiredAnswerLanguage === 'Greek' ? 'el' : undefined
  // What the speakers read (L1): a Greek prompt (never an English one), and the Greek answer, when it says something
  // the prompt's speaker does not. Agreement's adjective and noun are read as two items.
  const greekPrompt = forms || prompt.direction === 'greek-to-english'
  const promptSpeech = greekPrompt ? (agreement && noun ? `${adjective}, ${noun}` : prompt.promptText) : undefined
  const answerSpeech = agreement ? prompt.expectedAnswer : withArticle(prompt)
  // Listening's large speaker plays the prompt before and after the answer, so the feedback has none of its own.
  const answerSpeaker = !listening && answerSpeech !== promptSpeech && <SpeakerButton text={answerSpeech} label="Listen to the answer" />
  const label = formLabel(prompt.entry.features, prompt.entry.pos)
  // Focus the field inside the tap itself (iOS raises the keyboard only then); the next render makes it editable again.
  const goNext = () => {
    const input = field.current
    if (input) { input.readOnly = false; input.focus() }
    next()
  }
  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">{listening ? 'Listening' : agreement ? 'Agreement' : forms ? 'Form building' : prompt.direction === 'greek-to-english' ? 'Greek to English' : 'English to Greek'} · {LEVEL_NAMES[prompt.challengeLevel]}</p>
        {listening ? (
          <div className="listen-prompt">
            <SpeakerButton large text={prompt.promptText} label="Play it again" />
            {/* The Greek is shown once the answer is in; before that, only the question. */}
            {feedback
              ? <h2 id="review-title" className="prompt-text" lang="el">{prompt.promptText}</h2>
              : <h2 id="review-title" className="listen-question">What does it mean?</h2>}
            {!voice && <p className="note" role="status">This device has no Greek voice, so the word can’t be played. Settings says how to add one.</p>}
          </div>
        ) : (
          <PromptLine speak={promptSpeech}>
            <h2 id="review-title" className={agreement && noun ? 'prompt-text agreement-prompt' : 'prompt-text'} lang={greekPrompt ? 'el' : undefined}>
              {agreement && noun ? <><span className="agree-part">{adjective}</span> <span className="agree-part">+ {noun}</span></> : prompt.promptText}
            </h2>
          </PromptLine>
        )}
        {prompt.hint && (hintVisible
          ? <p className="form-hint"><GrammarLabel key={prompt.attempt} short={prompt.hint} long={formLabelLong(prompt.entry.features, prompt.entry.pos)} /></p>
          : <button type="button" className="hint-button" onClick={() => setRevealedFor(prompt.attempt)}>Show hint</button>)}
        {instruction && <p className="form-instruction">{instruction}</p>}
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
          <form id="answer-form" onSubmit={e => { e.preventDefault(); if (!feedback) { submit(); field.current?.focus() } }}>
            <label className="field-label" htmlFor="typed-answer">
              Your answer in {prompt.requiredAnswerLanguage}
              <input
                id="typed-answer"
                ref={field}
                value={answer}
                readOnly={Boolean(feedback)}
                className={feedback ? (feedback.correct || feedback.counted ? 'answer-correct' : 'answer-wrong') : undefined}
                lang={greek ? 'el' : undefined}
                inputMode="text"
                onFocus={greek ? onHint : undefined}
                onChange={e => { if (!feedback) setAnswer(e.target.value) }}
                onKeyDown={e => {
                  // During feedback the action bar holds Next, not Submit: Enter goes to the next prompt.
                  if (e.key === 'Enter' && feedback && !e.repeat && !e.nativeEvent.isComposing) { e.preventDefault(); goNext() }
                }}
                autoComplete="off"
              />
            </label>
            {greek && !hintSeen && <p className="keyboard-hint">Switch to your Greek keyboard to enter Greek letters.</p>}
          </form>
        )}
        {feedback && (
          <Feedback correct={feedback.correct} counted={feedback.counted} countAsCorrect={countAsCorrect}>
            {!feedback.correct && (diff ? (
              <span className="feedback-diff">
                <span className="diff-row"><span className="diff-label">Your answer:</span> <span lang={answerLang}>{marked(diff.typed, 'del')}</span></span>
                <span className="diff-row feedback-expected"><span className="diff-label">Expected answer:</span> <span lang={answerLang}>{marked(diff.expected, 'ins')}</span></span>
              </span>
            ) : <span className="feedback-expected"> Expected answer: <span lang={answerLang}>{prompt.expectedAnswer}</span></span>)}
            {noArticle && <span className="feedback-alternatives"> The article is part of the answer.</span>}
            {agreement
              ? <span className="feedback-form" lang="el"> {prompt.expectedAnswer}, {prompt.hint}{answerSpeaker}</span>
              : <span className="feedback-form" lang="el"> {listening ? prompt.promptText : withArticle(prompt)}{label ? `, ${label}` : ''}{forms || prompt.entry.greek === prompt.entry.wordGreek ? '' : ` (from ${prompt.entry.wordGreek})`}{answerSpeaker}</span>}
            {prompt.alsoAccepted.length > 0 && <span className="feedback-alternatives" lang={prompt.requiredAnswerLanguage === 'Greek' ? 'el' : undefined}> Also accepted: {prompt.alsoAccepted.join(', ')}</span>}
            {forms && <span className="feedback-alternatives"> Meaning: {agreement && prompt.partner ? `${prompt.entry.wordEnglish} + ${prompt.partner.wordEnglish}` : prompt.entry.english}</span>}
          </Feedback>
        )}
      </section>
      {/* After a choice, focus moves to Next; after typing it stays in the field, where Enter also goes on. */}
      {feedback
        ? <NextButton onNext={choice ? next : goNext} autoFocus={choice} />
        : !choice && <ActionBar><button className="primary-action" type="submit" form="answer-form" disabled={!answer.trim()}>Submit answer</button></ActionBar>}
    </>
  )
}
