import { useEffect, useState } from 'react'
import { evaluateAnswer } from './answerMatching'
import { Exercises } from './components/Exercises'
import { Review } from './components/Review'
import { Settings } from './components/Settings'
import { Shell } from './components/Shell'
import { Status } from './components/Status'
import type { Feedback, View } from './components/types'
import { defaultLearnerSettings, loadSettings, saveSettings, type LearnerSettings, type StorageLike } from './localState'
import { createReviewSession, type ReviewPrompt, type ReviewSession } from './reviewEngine'
import { deriveVocabularyFilterOptions, filterEligibleEntries, reconcileLearnerSettings } from './selection'
import { initialVocabularyLoadState, loadVocabulary, type LoadVocabularyOptions, type VocabularyLoadState } from './vocabulary'

export interface AppProps { readonly storage?: StorageLike; readonly loadOptions?: LoadVocabularyOptions }

export function App({ storage, loadOptions }: AppProps) {
  const [content, setContent] = useState<VocabularyLoadState>(initialVocabularyLoadState)
  const [settings, setSettings] = useState<LearnerSettings>(() => loadSettings(storage))
  const [view, setView] = useState<View>('exercises')
  const [session, setSession] = useState<ReviewSession>()
  const [prompt, setPrompt] = useState<ReviewPrompt>()
  const [feedback, setFeedback] = useState<Feedback>()
  const [answer, setAnswer] = useState('')
  const [hintSeen, setHintSeen] = useState(false)

  useEffect(() => {
    let active = true
    void loadVocabulary({ ...loadOptions, storage: loadOptions?.storage ?? storage }).then(next => {
      if (!active) return
      setContent(next)
      if (next.status === 'network-data' || next.status === 'cached-fallback') {
        const saved = loadSettings(storage)
        const reconciled = reconcileLearnerSettings(saved, deriveVocabularyFilterOptions(next.dataset.entries))
        setSettings(reconciled)
        if (!sameSettings(saved, reconciled)) saveSettings(reconciled, storage)
      }
    })
    return () => { active = false }
  }, [loadOptions, storage])

  const update = (fn: (current: LearnerSettings) => LearnerSettings) =>
    setSettings(current => {
      const next = fn(current)
      saveSettings(next, storage)
      return next
    })

  const clearReview = () => {
    setSession(undefined)
    setPrompt(undefined)
    setFeedback(undefined)
    setAnswer('')
  }
  const resetReview = () => { clearReview(); setView('exercises') }
  const navigate = (nextView: Exclude<View, 'review'>) => { clearReview(); setView(nextView) }

  if (content.status === 'loading' || content.status === 'first-load-failure') {
    const loading = content.status === 'loading'
    return (
      <Shell view={view} navigate={navigate} appearance={settings.appearancePreference}>
        <Status
          title={loading ? 'Loading vocabulary' : 'Vocabulary unavailable'}
          detail={loading ? 'Preparing your available exercise selection.' : 'Vocabulary could not be loaded and no saved vocabulary is available. Please reconnect and try again.'}
        />
      </Shell>
    )
  }

  const eligible = filterEligibleEntries(content.dataset.entries, settings)
  const options = deriveVocabularyFilterOptions(content.dataset.entries)

  const start = () => {
    if (!eligible.length) return
    const fresh = createReviewSession({ eligibleEntries: eligible, challengeLevel: settings.challengeLevel, promptDirectionPreference: settings.promptDirectionPreference })
    const first = fresh.nextPrompt()
    clearReview()
    if (first.status === 'ready') {
      setSession(fresh)
      setPrompt(first.prompt)
      setView('review')
    }
  }

  const next = () => {
    const item = session?.nextPrompt()
    setFeedback(undefined)
    setAnswer('')
    if (item?.status === 'ready') setPrompt(item.prompt)
    else resetReview()
  }

  const submit = () => {
    if (!prompt || prompt.challengeLevel === 'multiple-choice') return
    const result = evaluateAnswer({ challengeLevel: prompt.challengeLevel, expectedAnswer: prompt.expectedAnswer, submittedAnswer: answer, expectedAnswerLanguage: prompt.requiredAnswerLanguage })
    if (prompt.requiredAnswerLanguage === 'Greek') setHintSeen(true)
    setFeedback({ correct: result.correct })
  }

  return (
    <Shell view={view} navigate={navigate} appearance={settings.appearancePreference}>
      {content.status === 'cached-fallback' && <p className="content-status" role="status">Using saved vocabulary while the latest update is unavailable.</p>}
      {view === 'exercises' && <Exercises settings={settings} options={options} count={eligible.length} update={update} start={start} />}
      {view === 'settings' && <Settings appearance={settings.appearancePreference} status={content.status} update={appearancePreference => update(s => ({ ...s, appearancePreference }))} />}
      {view === 'review' && prompt && (
        <Review
          prompt={prompt}
          feedback={feedback}
          answer={answer}
          hintSeen={hintSeen}
          setAnswer={setAnswer}
          onHint={() => setHintSeen(true)}
          submit={submit}
          choose={choice => setFeedback({ correct: choice.isCorrect, selected: choice.text })}
          next={next}
          exercises={resetReview}
        />
      )}
    </Shell>
  )
}

function sameSettings(a: LearnerSettings, b: LearnerSettings) { return a.challengeLevel === b.challengeLevel && a.promptDirectionPreference === b.promptDirectionPreference && a.appearancePreference === b.appearancePreference && a.selectedChapters.join('\0') === b.selectedChapters.join('\0') && a.selectedWordTypes.join('\0') === b.selectedWordTypes.join('\0') }
export { defaultLearnerSettings }
