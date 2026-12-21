import { useState } from 'react'
import type { GrammarGroup } from '../nameTheForm'
import type { ReviewPrompt } from '../reviewEngine'
import { customGroupLabels } from './types'
import { ActionBar, Feedback, NextButton } from './ActionBar'
import { PromptLine } from './controls'
import type { Feedback as FeedbackState } from './types'

interface NameFormReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  /** Counts the wrong answer on screen as correct; absent when it cannot be. */
  countAsCorrect?: () => void
}

const GROUP_LABELS: Record<GrammarGroup, string> = { ...customGroupLabels, person: 'Person' }

const VALUE_LABELS: Record<string, string> = {
  present: 'Present', past: 'Past', future: 'Future',
  '1sg': '1st sg.', '2sg': '2nd sg.', '3sg': '3rd sg.', '1pl': '1st pl.', '2pl': '2nd pl.', '3pl': '3rd pl.',
  m: 'Masc.', f: 'Fem.', n: 'Neut.',
  nom: 'Nom.', acc: 'Acc.', gen: 'Gen.', voc: 'Voc.',
  sg: 'Singular', pl: 'Plural',
  strong: 'Strong', weak: 'Weak',
}
const VALUE_NAMES: Record<string, string> = {
  '1sg': '1st person singular', '2sg': '2nd person singular', '3sg': '3rd person singular',
  '1pl': '1st person plural', '2pl': '2nd person plural', '3pl': '3rd person plural',
  m: 'masculine', f: 'feminine', n: 'neuter', nom: 'nominative', acc: 'accusative', gen: 'genitive', voc: 'vocative',
}

/**
 * One Name the form prompt: a form alone, and one row of buttons per grammar group (tense and person, or gender,
 * case and number). The learner picks one value per row, then checks. Any reading that fits the spelling counts.
 * The picks are kept until Check and never saved, like a typed answer; the App remounts this per prompt.
 */
export function NameFormReview({ prompt, feedback, choose, next, countAsCorrect }: NameFormReviewProps) {
  const groups = prompt.grammarGroups ?? []
  const [picked, setPicked] = useState<Partial<Record<GrammarGroup, string>>>({})
  const accepted = new Set(prompt.acceptedAnswers)
  const selection = groups.map(({ group }) => picked[group])
  const complete = selection.every(value => value !== undefined)

  // After an answer: the learner's picks, and the right answer nearest to them, to mark buttons.
  const chosen = feedback?.selected?.split(' ') ?? []
  const shown = feedback && (feedback.correct
    ? chosen
    : [...accepted].map(answer => answer.split(' ')).sort((a, b) => matches(b, chosen) - matches(a, chosen))[0] ?? [])
  const labels = (prompt.readings ?? []).map(reading => reading.label)

  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">Name the form</p>
        {/* The form on screen is the answer's Greek too, so one speaker serves the prompt and the feedback. */}
        <PromptLine speak={prompt.promptText}>
          <h2 id="review-title" className="prompt-text" lang="el">{prompt.promptText}</h2>
        </PromptLine>
        {prompt.entry.wordGreek !== prompt.entry.greek && <p className="name-source">from <span lang="el">{prompt.entry.wordGreek}</span></p>}
        <p className="articles-question">Which form is it?</p>
        <div className="answer-rows">
          {groups.map(({ group, values }, index) => (
            <div className="answer-row" role="group" aria-label={GROUP_LABELS[group]} key={group}>
              <span className="answer-row-label" aria-hidden="true">{GROUP_LABELS[group]}</span>
              <div className={values.length === 2 ? 'answer-buttons pair' : values.length === 3 || group === 'person' ? 'answer-buttons few' : 'answer-buttons'}>
                {values.map(value => {
                  const right = shown?.[index] === value
                  const wrong = Boolean(feedback) && chosen[index] === value && !right
                  return (
                    <button
                      type="button"
                      key={value}
                      className={`choice answer-button ${right ? 'correct' : ''} ${wrong ? 'incorrect' : ''}`}
                      disabled={Boolean(feedback)}
                      aria-pressed={feedback ? undefined : picked[group] === value}
                      aria-label={VALUE_NAMES[value]}
                      onClick={() => setPicked(current => ({ ...current, [group]: value }))}
                    >{VALUE_LABELS[value] ?? value}</button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        {feedback && (
          <Feedback correct={feedback.correct} counted={feedback.counted} countAsCorrect={countAsCorrect}>
            {!feedback.correct && <span className="feedback-expected"> Expected answer: {labels.join(' or ')}</span>}
            {feedback.correct && labels.length > 1 && <span className="feedback-alternatives"> It can be {labels.join(' or ')}.</span>}
            <span className="feedback-form"> <span lang="el">{prompt.entry.greek}</span>{prompt.entry.wordGreek !== prompt.entry.greek && <>, from <span lang="el">{prompt.entry.wordGreek}</span></>}</span>
            <span className="feedback-alternatives"> Meaning: {prompt.entry.english}</span>
          </Feedback>
        )}
      </section>
      {feedback ? <NextButton onNext={next} /> : (
        <ActionBar>
          <button
            type="button"
            className="primary-action"
            disabled={!complete}
            onClick={() => {
              const answer = selection.join(' ')
              choose({ text: answer, isCorrect: accepted.has(answer) })
            }}
          >Check</button>
        </ActionBar>
      )}
    </>
  )
}

/** How many groups two answers agree on. */
function matches(a: readonly string[], b: readonly string[]): number {
  return a.filter((value, index) => b[index] === value).length
}
