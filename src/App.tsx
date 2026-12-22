import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { evaluateAnswer } from './answerMatching'
import { wordFormsLookup } from './articles'
import { formAnswerMatches } from './formBuilding'
import { spellingLookup } from './spelling'
import { ArticlesReview } from './components/ArticlesReview'
import { NameFormReview } from './components/NameFormReview'
import { SpellingReview } from './components/SpellingReview'
import { AccentReview } from './components/AccentReview'
import { Review } from './components/Review'
import { detectInstallEnvironment, useInstallPrompt } from './components/InstallHelp'
import { Settings } from './components/Settings'
import { Shell } from './components/Shell'
import { Statistics } from './components/Statistics'
import { Status } from './components/Status'
import { Study } from './components/Study'
import { ReviewHeader } from './components/ReviewHeader'
import { SessionSummary } from './components/SessionSummary'
import { UpdateBanner } from './components/UpdateBanner'
import { getDefaultPwaUpdate, type PwaUpdate } from './pwaUpdate'
import { getDefaultSpeech, SpeechContext, type Speech } from './speech'
import { activities, UNSAVED_NOTE, type TabView, type View } from './components/types'
import { activityEntries, advanceActiveReview, answeredCount, canCountAsCorrect, countAsCorrect, hasResumableReview, isFinished, resumableReview, resumeActiveReview, startActiveReview, startFocusedReview, startMissedReview, submitActiveReview, type ActiveReview, type ReviewContext } from './activeReview'
import { openDatabase, requestPersistence, type Database } from './database'
import { loadLearnerStore, type LearnerStore } from './learnerStore'
import { applySetup, chooseActivity, defaultLearnerSettings, loadSettings, noneSetAside, removeLegacyRecords, saveSettings, withRecentSetup, type Activity, type LearnerSettings, type RecentSetup, type SetAside, type StorageLike } from './localState'
import type { RandomSource } from './reviewEngine'
import { describeChapters, deriveVocabularyFilterOptions, filterEligibleEntries, inChapters, reconcileLearnerSettings, type VocabularyFilterOptions } from './selection'
import { queueable, weakForms } from './weakWords'
import { dailyStudy, dueForms } from './dailyStudy'
import { localDay } from './schedule'
import { computeStatistics } from './statistics'
import { initialVocabularyLoadState, loadVocabulary, summarizeContentStatus, type LoadVocabularyOptions, type VocabularyEntry, type VocabularyLoadState } from './vocabulary'

export interface AppProps {
  /** Where settings are kept; defaults to localStorage. */
  readonly storage?: StorageLike
  /** The database for progress, the saved review and the vocabulary copy; opened here when not given. */
  readonly database?: Promise<Database | undefined>
  readonly loadOptions?: LoadVocabularyOptions
  /** Injected by tests for fixed timestamps, queues, and session IDs. */
  readonly now?: () => Date
  readonly random?: RandomSource
  readonly createSessionId?: () => string
  /** Service-worker update state and actions; defaults to the real implementation. Tests inject a fake driver. */
  readonly pwaUpdate?: PwaUpdate
  /** The device's Greek voice, for the speaker buttons; defaults to the browser's. Tests inject a fake driver. */
  readonly speech?: Speech
}

/** Gives everything in the app the device's Greek voice. */
export function App({ speech, ...props }: AppProps) {
  const voice = useMemo(() => speech ?? getDefaultSpeech(), [speech])
  return <SpeechContext.Provider value={voice}><Learner {...props} speech={voice} /></SpeechContext.Provider>
}

/** The app itself: the launch, the Study choices, the review on screen, and which view shows. */
function Learner({ storage, database, loadOptions, now, random, createSessionId, pwaUpdate, speech }: Omit<AppProps, 'speech'> & { readonly speech: Speech }) {
  const updates = useMemo(() => pwaUpdate ?? getDefaultPwaUpdate(), [pwaUpdate])
  const updateState = useSyncExternalStore(updates.subscribe, updates.getState)
  const opening = useMemo(() => database ?? openDatabase(), [database])
  // Progress and the saved review, read once at launch together with the vocabulary.
  const [store, setStore] = useState<LearnerStore>()
  const context = useMemo<ReviewContext | undefined>(() => store && ({ store, now, random, createSessionId, onSaved: ok => setSaveFailed(!ok) }), [store, now, random, createSessionId])
  const [content, setContent] = useState<VocabularyLoadState>(initialVocabularyLoadState)
  const [settings, setSettings] = useState<LearnerSettings>(() => loadSettings(storage))
  const [view, setView] = useState<View>('study')
  const [active, setActive] = useState<ActiveReview>()
  // A review that has just ended, for its end screen. It is no longer saved.
  const [done, setDone] = useState<ActiveReview>()
  const [answer, setAnswer] = useState('')
  const [hintSeen, setHintSeen] = useState(false)
  // True while the latest save of progress or the review failed (storage full, private browsing, blocked).
  const [saveFailed, setSaveFailed] = useState(false)
  const installPrompt = useInstallPrompt()
  const installEnvironment = useMemo(detectInstallEnvironment, [])
  // What the saved review covers, for Study's Resume strip. It is read from storage only when the
  // saved review can have changed (leaving a review, starting one), not on every tap.
  const [resumable, setResumable] = useState<string>()
  // Forms set aside by hand, per activity: kept in the store, mirrored here so Study and Statistics redraw on a change.
  const [setAside, setSetAside] = useState<SetAside>(noneSetAside)

  const entries = content.status === 'loading' || content.status === 'first-load-failure' ? undefined : content.dataset.entries
  // The vocabulary and settings are replaced, never edited in place, so these recount on every change.
  const options = useMemo(() => entries && deriveVocabularyFilterOptions(entries), [entries])
  const wordForms = useMemo(() => wordFormsLookup(entries ?? []), [entries])
  const spellings = useMemo(() => spellingLookup(entries ?? []), [entries])
  // The forms the next review would practise: the Study choices, narrowed to what the chosen activity can use.
  const eligible = useMemo(() => entries ? activityEntries(filterEligibleEntries(entries, settings), settings, wordForms, spellings, entries) : [], [entries, settings, wordForms, spellings])
  // What a review queues: the eligible forms but those set aside in the activity. The others still decide wrong
  // choices, hints and accepted answers.
  const queue = useMemo(() => queueable(eligible, setAside, settings.activity), [eligible, setAside, settings.activity])
  // Weak words: the eligible forms missed before in this activity, worst first, for Study. Progress is replaced on
  // every answer, never edited in place, so this recounts only when progress or the choices change, and not at all
  // during a review.
  const progress = view === 'study' ? store?.progress : undefined
  const weak = useMemo(() => progress ? weakForms(eligible, progress, settings.activity, setAside) : [], [eligible, progress, settings.activity, setAside])
  // Daily Study: what is due today in each activity, from every chapter. Today is read on every draw of Study, so a
  // Study left open past midnight counts the new day's forms on its next draw.
  const today = localDay((now ?? (() => new Date()))())
  const entryIds = useMemo(() => new Set((entries ?? []).map(entry => entry.id)), [entries])
  const daily = useMemo(() => progress && dailyStudy(progress, entryIds, setAside, today), [progress, entryIds, setAside, today])
  // Each chapter's accuracy over every activity, as Statistics counts it, for the chapter tiles on Study.
  const entriesById = useMemo(() => new Map((entries ?? []).map(entry => [entry.id, entry])), [entries])
  const chapterAccuracy = useMemo(() => {
    if (!progress) return undefined
    const { chapters } = computeStatistics({ progress, lookup: id => { const entry = entriesById.get(id); return entry && { chapter: entry.chapter, wordType: entry.pos } } })
    return new Map(chapters.map(group => [group.key, group]))
  }, [progress, entriesById])

  useEffect(() => {
    let mounted = true
    void (async () => {
      // The records kept in localStorage before IndexedDB are removed, not copied.
      removeLegacyRecords(storage)
      // The vocabulary is fetched while the database opens; only its cache waits for the database.
      const cache = loadOptions?.cache ?? {
        read: async () => (await opening)?.vocabularyCache.read(),
        write: async (record: unknown) => (await opening)?.vocabularyCache.write(record) ?? false,
      }
      const [next, loaded] = await Promise.all([loadVocabulary({ ...loadOptions, cache }), opening.then(loadLearnerStore)])
      const db = await opening
      if (!mounted) return
      if (next.status === 'network-data' || next.status === 'cached-fallback') {
        const saved = loadSettings(storage)
        const reconciled = reconcileLearnerSettings(saved, deriveVocabularyFilterOptions(next.dataset.entries))
        setSettings(reconciled)
        if (!sameSettings(saved, reconciled)) saveSettings(reconciled, storage)
        // Keep progress only for entries that still exist in the vocabulary.
        void loaded.retainOnly(new Set(next.dataset.entries.map(entry => entry.id)))
        // A saved session is judged only by its own validity against this vocabulary; it carries its own selection.
        const restored = resumeActiveReview(next.dataset.entries, { store: loaded, now, random, createSessionId, onSaved: ok => setSaveFailed(!ok) })
        if (restored) { setActive(restored); setView('review') }
      }
      setStore(loaded)
      setSetAside(loaded.setAside)
      setContent(next)
      void requestPersistence(db)
    })()
    return () => { mounted = false }
    // The launch runs once per database and vocabulary source; the review callbacks are read when it runs.
  }, [loadOptions, storage, opening])

  const update = (fn: (current: LearnerSettings) => LearnerSettings) =>
    setSettings(current => {
      const next = fn(current)
      saveSettings(next, storage)
      return next
    })

  const banner = <UpdateBanner state={updateState} inReview={view === 'review'} onUpdate={() => { void updates.applyUpdate() }} />

  // Leaving a review never ends it: the saved session stays in storage so it can be resumed.
  const leaveReview = () => {
    speech.stop()
    setActive(undefined)
    setAnswer('')
    setResumable(entries && options && context ? savedReviewSummary(entries, options, context) : undefined)
  }
  const resetReview = () => { leaveReview(); setView('study') }
  // Pressing the tab you are already on resumes the saved review, if there is one.
  const navigate = (nextView: TabView) => {
    if (nextView === view && entries && context && hasResumableReview(entries, context)) {
      resume()
      return
    }
    leaveReview()
    setDone(undefined)
    setView(nextView)
  }

  if (!entries || !options || !store || !context) {
    const loading = content.status === 'loading'
    if (!loading && view === 'statistics' && store) {
      return <Shell view={view} navigate={navigate} appearance={settings.appearancePreference} palette={settings.palettePreference} banner={banner}><Statistics entries={undefined} store={store} exercises={() => navigate('study')} /></Shell>
    }
    return (
      <Shell view={view} navigate={navigate} appearance={settings.appearancePreference} palette={settings.palettePreference} banner={banner}>
        <Status
          title={loading ? 'Loading vocabulary' : 'Vocabulary unavailable'}
          detail={loading ? 'Preparing your available exercise selection.' : 'Vocabulary could not be loaded and no saved vocabulary is available. Please reconnect and try again.'}
        />
      </Shell>
    )
  }

  /**
   * Shows a review, and plays a Listening prompt that is waiting for its answer. Called from the tap that opens it
   * (Start, Next, Resume), because iOS speaks only in answer to a tap.
   */
  const show = (review: ActiveReview | undefined) => {
    setActive(review)
    if (review?.prompt.activity === 'listening' && !review.feedback) speech.speak(review.prompt.promptText)
  }
  /** Listening needs the device's Greek voice; without one it does not start. */
  const canStart = (activity: Activity) => activity !== 'listening' || speech.getState().voice !== undefined

  /** Starts a review of `pool` with `chosen` Study choices; false when there is nothing to start. */
  const startWith = (chosen: LearnerSettings, pool: readonly VocabularyEntry[]): boolean => {
    const forms = queueable(pool, setAside, chosen.activity)
    if (!forms.length || !canStart(chosen.activity)) return false
    const fresh = startActiveReview(pool, chosen, context, entries, forms)
    // A start that finds no prompt clears the saved review.
    if (!fresh) setResumable(undefined)
    // A started setup becomes the latest for Start again, and its chapters the ones Last used brings back.
    if (fresh) update(s => withRecentSetup(s.selectedChapters.length && !sameList(s.lastChapters, s.selectedChapters) ? { ...s, lastChapters: s.selectedChapters } : s))
    setAnswer('')
    show(fresh)
    if (fresh) setView('review')
    return Boolean(fresh)
  }
  const start = () => startWith(settings, eligible)
  /** Start again: applies a recent setup and starts it. If it has nothing to start now, Study shows it and says why. */
  const startSetup = (setup: RecentSetup) => {
    const chosen = applySetup(settings, setup)
    update(s => applySetup(s, setup))
    startWith(chosen, activityEntries(filterEligibleEntries(entries, chosen), chosen, wordForms, spellings, entries))
  }

  /** Starts a review of only `forms`, once each, out of `pool`; not a setup for Start again. */
  const startFocused = (chosen: LearnerSettings, pool: readonly VocabularyEntry[], forms: readonly VocabularyEntry[]): boolean => {
    if (!canStart(chosen.activity)) return false
    const fresh = startFocusedReview(pool, forms, chosen, context, entries)
    if (!fresh) return false
    setAnswer('')
    setDone(undefined)
    show(fresh)
    setView('review')
    return true
  }
  /** Weak words: the worst of them, up to the session length, with the Study choices. */
  const startWeak = () => startFocused(settings, eligible, weak.slice(0, settings.sessionLength || weak.length))
  /**
   * Practise these, from Statistics: a review of some forms in one activity, whatever Study's chapters, word types,
   * tags and forms are. Every form the activity can use is eligible, so it grades as in any review; Answer by and
   * Direction are the activity's own. False when the activity can use none of them now.
   */
  const practiseForms = (activity: Activity, entryIds: readonly string[]): boolean => {
    const { chosen, pool } = everyChapter(activity)
    const ids = new Set(entryIds)
    return startFocused(chosen, pool, pool.filter(entry => ids.has(entry.id)))
  }
  /** Daily Study: the most overdue forms of one activity, from every chapter, up to the session length. */
  const startDaily = (activity: Activity): boolean => {
    const { chosen, pool } = everyChapter(activity)
    const due = dueForms(pool, store.progress, activity, setAside, today)
    return startFocused(chosen, pool, due.slice(0, chosen.sessionLength || due.length))
  }
  /**
   * The Study choices for a review of one activity over every chapter, whatever Study's chapters, word types, tags
   * and forms are, and every form that activity can use, which decide wrong choices, hints and accepted answers.
   * Answer by and Direction are the activity's own (what it last used); Study's choices are not changed.
   */
  function everyChapter(activity: Activity): { chosen: LearnerSettings; pool: readonly VocabularyEntry[] } {
    const chosen: LearnerSettings = { ...chooseActivity(settings, activity), selectedChapters: [], selectedWordTypes: [], selectedTags: [], formsPreset: 'all', customForms: {} }
    return { chosen, pool: activityEntries(entries!, chosen, wordForms, spellings, entries) }
  }
  const setFormAside = (activity: Activity, entryId: string, aside: boolean) => {
    const saved = store.setFormAside(activity, entryId, aside)
    setSetAside(store.setAside)
    void saved.then(ok => setSaveFailed(!ok))
  }

  const resume = () => {
    const restored = resumeActiveReview(entries, context)
    setAnswer('')
    if (!restored) setResumable(undefined)
    show(restored)
    if (restored) setView('review')
  }

  const next = () => {
    if (!active?.feedback) return
    speech.stop()
    // The last prompt of a review with a length: show how it went. A finished review is not resumed.
    if (isFinished(active)) {
      void context.store.clearSession()
      setDone(active)
      setActive(undefined)
      setAnswer('')
      setResumable(undefined)
      setView('summary')
      return
    }
    const advanced = advanceActiveReview(active, context)
    setAnswer('')
    if (advanced) show(advanced)
    else resetReview()
  }

  const submit = () => {
    const prompt = active?.prompt
    if (!active || !prompt || prompt.challengeLevel === 'multiple-choice') return
    const { challengeLevel } = prompt
    // Form building and Agreement check every letter (see normalizeFormAnswer); Meaning forgives sound-alike vowels in Typing.
    const correct = prompt.activity === 'forms' || prompt.activity === 'agreement'
      ? formAnswerMatches(answer, prompt.acceptedAnswers, challengeLevel)
      : prompt.acceptedAnswers.some(expectedAnswer => evaluateAnswer({ challengeLevel, expectedAnswer, submittedAnswer: answer, expectedAnswerLanguage: prompt.requiredAnswerLanguage }).correct)
    if (prompt.requiredAnswerLanguage === 'Greek') setHintSeen(true)
    setActive(submitActiveReview(active, { correct }, context))
  }

  const choose = (choice: { text: string; isCorrect: boolean }) => {
    if (active) setActive(submitActiveReview(active, { correct: choice.isCorrect, selected: choice.text }, context))
  }

  /** Count as correct, while a wrong answer's feedback can still be counted. */
  const countCorrect = active && canCountAsCorrect(active) ? () => setActive(countAsCorrect(active, context)) : undefined

  const practiseMissed = () => {
    const fresh = done && startMissedReview(done, entries, context)
    setDone(undefined)
    setAnswer('')
    show(fresh)
    setView(fresh ? 'review' : 'study')
  }
  const startAnother = () => {
    setDone(undefined)
    if (!start()) setView('study')
  }
  /**
   * End review: the review ends where it is and is no longer saved. With answers, the summary shows how it went and
   * offers the missed forms again, as at the end of a review with a length; with none, Study.
   */
  const endReview = () => {
    if (!active) return
    speech.stop()
    void context.store.clearSession()
    setResumable(undefined)
    setAnswer('')
    if (answeredCount(active) === 0) {
      setActive(undefined)
      setView('study')
      return
    }
    setDone(active)
    setActive(undefined)
    setView('summary')
  }
  const header = view === 'review' && active ? <ReviewHeader answered={answeredCount(active)} limit={active.limit} pause={resetReview} end={endReview} /> : undefined

  return (
    <Shell view={view} navigate={navigate} appearance={settings.appearancePreference} palette={settings.palettePreference} banner={banner} header={header}>
      {content.status === 'cached-fallback' && <p className="content-status" role="status">Using saved vocabulary because {summarizeContentStatus(content).reason}.</p>}
      {!store.available && <p className="content-status save-warning" role="alert">{UNSAVED_NOTE}</p>}
      {store.available && saveFailed && <p className="content-status save-warning" role="alert">Your answers can’t be saved on this device right now, so progress from here on may be lost. The phone may be low on storage, or this may be a private browsing window.</p>}
      {view === 'study' && <Study settings={settings} options={options} entries={entries} count={queue.length} chapterAccuracy={chapterAccuracy} allSetAside={queue.length === 0 && eligible.length > 0} weakCount={weak.length} startWeak={startWeak} daily={daily} today={today} startDaily={startDaily} update={update} start={start} startSetup={startSetup} resumable={resumable} resume={resume} />}
      {view === 'statistics' && <Statistics entries={entries} store={store} exercises={() => navigate('study')} setAside={setAside} setFormAside={setFormAside} practise={practiseForms} />}
      {view === 'summary' && done && <SessionSummary done={done} entries={entries} options={options} practiseMissed={practiseMissed} startAnother={startAnother} study={() => navigate('study')} />}
      {view === 'settings' && <Settings updateState={updateState} saving={store.available} appearance={settings.appearancePreference} status={content} install={{ environment: installEnvironment, promptEvent: installPrompt.event, onPromptUsed: installPrompt.clear }} update={appearancePreference => update(s => ({ ...s, appearancePreference }))} hints={{ preference: settings.hintPreference, update: hintPreference => update(s => ({ ...s, hintPreference })) }} palette={{ preference: settings.palettePreference, update: palettePreference => update(s => ({ ...s, palettePreference })) }} />}
      {view === 'review' && active && active.prompt.activity === 'articles' && (
        <ArticlesReview prompt={active.prompt} feedback={active.feedback} choose={choose} next={next} countAsCorrect={countCorrect} />
      )}
      {view === 'review' && active && active.prompt.activity === 'name' && (
        <NameFormReview key={`${active.sessionId}:${active.prompt.attempt}`} prompt={active.prompt} feedback={active.feedback} choose={choose} next={next} countAsCorrect={countCorrect} />
      )}
      {view === 'review' && active && active.prompt.activity === 'spelling' && (
        <SpellingReview prompt={active.prompt} feedback={active.feedback} choose={choose} next={next} countAsCorrect={countCorrect} />
      )}
      {view === 'review' && active && active.prompt.activity === 'accent' && (
        <AccentReview prompt={active.prompt} feedback={active.feedback} choose={choose} next={next} countAsCorrect={countCorrect} />
      )}
      {view === 'review' && active && (active.prompt.activity === 'recall' || active.prompt.activity === 'forms' || active.prompt.activity === 'agreement' || active.prompt.activity === 'listening') && (
        <Review
          prompt={active.prompt}
          feedback={active.feedback}
          answer={answer}
          hintSeen={hintSeen}
          setAnswer={setAnswer}
          onHint={() => setHintSeen(true)}
          submit={submit}
          choose={choose}
          next={next}
          countAsCorrect={countCorrect}
          exercises={resetReview}
          hintPreference={settings.hintPreference}
        />
      )}
    </Shell>
  )
}

const sameList = (a: readonly string[], b: readonly string[]) => a.join('\0') === b.join('\0')
function sameSettings(a: LearnerSettings, b: LearnerSettings) { return JSON.stringify(a) === JSON.stringify(b) }

/** What the saved review covers, for the Study screen's resume strip, or `undefined` if none can be resumed. */
function savedReviewSummary(entries: readonly VocabularyEntry[], options: VocabularyFilterOptions, context: ReviewContext): string | undefined {
  const saved = resumableReview(entries, context)
  if (!saved) return undefined
  const activity = activities.find(item => item.value === (saved.selection.activity ?? 'recall'))?.label
  const forms = (saved.queueEntryIds ?? saved.eligibleEntryIds).length
  const progress = saved.limit ? `${answeredCount(saved)} of ${saved.limit} answered` : `${forms} ${forms === 1 ? 'form' : 'forms'}`
  return `${activity} in ${inChapters(describeChapters(saved.selection.selectedChapters, options))}, ${progress}`
}
export { defaultLearnerSettings }
