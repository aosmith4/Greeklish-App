import type { ReviewPrompt } from '../reviewEngine'
import { Feedback, NextButton } from './ActionBar'
import { PromptLine, SpeakerButton } from './controls'
import type { Feedback as FeedbackState } from './types'

type Gender = 'm' | 'f' | 'n'
const GENDERS: readonly { value: Gender; label: string; name: string }[] = [
  { value: 'm', label: 'Masc.', name: 'masculine' }, { value: 'f', label: 'Fem.', name: 'feminine' }, { value: 'n', label: 'Neut.', name: 'neuter' },
]
const CASES = [{ value: 'nom', label: 'Nom.', name: 'nominative' }, { value: 'acc', label: 'Acc.', name: 'accusative' }, { value: 'gen', label: 'Gen.', name: 'genitive' }] as const
/** The definite article by number, case and gender (masculine, feminine, neuter), in the order Study and Name the form use. */
const ARTICLE_TABLE = {
  sg: { nom: ['ο', 'η', 'το'], acc: ['τον', 'την', 'το'], gen: ['του', 'της', 'του'] },
  pl: { nom: ['οι', 'οι', 'τα'], acc: ['τους', 'τις', 'τα'], gen: ['των', 'των', 'των'] },
} as const
const ALL_ARTICLES = new Set<string>(Object.values(ARTICLE_TABLE).flatMap(byCase => Object.values(byCase).flat()))

/** True when the buttons are all twelve articles (forms other than the nominative are in the review). */
const isEveryArticle = (prompt: ReviewPrompt) => {
  const values = new Set((prompt.answerRows ?? []).flatMap(row => row.buttons.map(button => button.value)))
  return values.size === ALL_ARTICLES.size && [...values].every(value => ALL_ARTICLES.has(value))
}

/**
 * The twelve articles as the article table: singular above plural, cases down, genders across, so a button's place
 * is its grammar. A form the table repeats (το, του, οι, τα, των) is a button in each of its cells, and either gives
 * the same answer. After an answer the right cells in the word's own gender are marked, and the article picked, if
 * wrong, once: in that gender's column if it is there.
 */
function ArticleTable({ prompt, feedback, choose }: Pick<ArticlesReviewProps, 'prompt' | 'feedback' | 'choose'>) {
  const accepted = new Set(prompt.acceptedAnswers)
  const gender = prompt.entry.features.gender as Gender | undefined
  const cells = (['sg', 'pl'] as const).flatMap(number => CASES.flatMap(({ value }) => ARTICLE_TABLE[number][value].map((article, column) => ({ number, grammaticalCase: value, gender: GENDERS[column].value, article }))))
  const wrong = feedback && !feedback.correct
    ? cells.find(cell => cell.article === feedback.selected && cell.gender === gender) ?? cells.find(cell => cell.article === feedback.selected)
    : undefined
  return (
    <div className="article-tables" lang="el">
      {(['sg', 'pl'] as const).map(number => (
        <table className="article-table" key={number}>
          <caption lang="en">{number === 'sg' ? 'Singular' : 'Plural'}</caption>
          <thead lang="en">
            <tr><td />{GENDERS.map(item => <th scope="col" key={item.value}><abbr title={item.name}>{item.label}</abbr></th>)}</tr>
          </thead>
          <tbody>
            {CASES.map(({ value, label, name }) => (
              <tr key={value}>
                <th scope="row" lang="en"><abbr title={name}>{label}</abbr></th>
                {ARTICLE_TABLE[number][value].map((article, column) => {
                  const cell = cells.find(item => item.number === number && item.grammaticalCase === value && item.gender === GENDERS[column].value)
                  const right = Boolean(feedback) && accepted.has(article) && (gender === undefined || GENDERS[column].value === gender)
                  return (
                    <td key={column}>
                      <button
                        type="button"
                        className={`choice answer-button ${right ? 'correct' : ''} ${cell === wrong ? 'incorrect' : ''}`}
                        disabled={Boolean(feedback)}
                        onClick={() => choose({ text: article, isCorrect: accepted.has(article) })}
                      >{article}</button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  )
}

interface ArticlesReviewProps {
  prompt: ReviewPrompt
  feedback?: FeedbackState
  choose: (choice: { text: string; isCorrect: boolean }) => void
  next: () => void
  /** Counts the wrong answer on screen as correct; absent when it cannot be. */
  countAsCorrect?: () => void
}

/**
 * One Articles & pronouns prompt: a noun or verb form alone, and fixed rows of article or pronoun buttons that
 * stay in the same place for the whole review. Every button whose answer fits the spelling is correct.
 */
export function ArticlesReview({ prompt, feedback, choose, next, countAsCorrect }: ArticlesReviewProps) {
  const verb = prompt.entry.pos === 'verb'
  const accepted = new Set(prompt.acceptedAnswers)
  const readings = prompt.readings ?? []
  const meaning = verb ? prompt.entry.english : prompt.entry.wordEnglish
  return (
    <>
      <section className="card review-card" aria-labelledby="review-title">
        <p className="eyebrow">Articles &amp; pronouns</p>
        <PromptLine speak={prompt.promptText}>
          <h2 id="review-title" className="prompt-text" lang="el">{prompt.promptText}</h2>
        </PromptLine>
        <p className="articles-question">{verb ? 'Which pronoun goes with it?' : 'Which article goes with it?'}</p>
        {/* Every article: the table. Only ο η το (dictionary forms), the nominatives, or the pronouns: rows. */}
        {!verb && isEveryArticle(prompt)
          ? <ArticleTable prompt={prompt} feedback={feedback} choose={choose} />
          : <div className="answer-rows" lang="el">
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
        </div>}
        {feedback && (
          <Feedback correct={feedback.correct} counted={feedback.counted} countAsCorrect={countAsCorrect}>
            {!feedback.correct && <span className="feedback-expected"> Expected answer: <span lang="el">{prompt.acceptedAnswers.join(' or ')}</span></span>}
            <span className="feedback-form" lang="el"> {readings.map(reading => reading.label ? `${reading.phrase}, ${reading.label}` : reading.phrase).join(' · ')}{readings[0] && <SpeakerButton text={readings[0].phrase} label="Listen to the answer" />}</span>
            <span className="feedback-alternatives"> Meaning: {meaning}</span>
          </Feedback>
        )}
      </section>
      {feedback && <NextButton onNext={next} />}
    </>
  )
}
