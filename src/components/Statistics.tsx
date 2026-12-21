import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LearnerStore } from '../learnerStore'
import { ACTIVITIES, noneSetAside, usesAnswerBy, type Activity, type ProgressTotals, type SetAside } from '../localState'
import { deriveVocabularyFilterOptions } from '../selection'
import { computeStatistics, formatAccuracy, formatShortAccuracy, type AccuracyGroup, type WordRollup } from '../statistics'
import type { VocabularyEntry } from '../vocabulary'
import { PROBLEM_MIN_MISSES, problemWords, type FormInActivity } from '../weakWords'
import { describeForm } from './describeForm'
import { activities, directions, levels, wordTypeLabel } from './types'

interface StatisticsProps {
  /** The current vocabulary entries, or `undefined` when no vocabulary is available. */
  entries: readonly VocabularyEntry[] | undefined
  store: LearnerStore
  exercises: () => void
  /** Forms set aside by hand, per activity. */
  setAside?: SetAside
  setFormAside?: (activity: Activity, entryId: string, aside: boolean) => void
  /** Starts a review of these forms in this activity; false when the activity can use none of them now. */
  practise?: (activity: Activity, entryIds: readonly string[]) => boolean
}

const levelLabel = (key: string) => levels.find(level => level.value === key)?.label ?? key
const activityLabel = (key: string) => activities.find(activity => activity.value === key)?.label ?? key
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const directionLabel = (key: string) => directions.find(direction => direction.value === key)?.label ?? key

/** Every number here is derived from the progress in memory when the view opens, and after a reset. */
export function Statistics({ entries, store, exercises, setAside = noneSetAside, setFormAside, practise }: StatisticsProps) {
  const [progress, setProgress] = useState<ProgressTotals>(() => store.progress)
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState(false)
  const [justReset, setJustReset] = useState(false)
  // The activity whose Practise these found nothing it can use now, for the note under it.
  const [cannotPractise, setCannotPractise] = useState<string>()
  // The breakdowns are folded away until opened, so the screen does not scroll through every one of them.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (section: string) => setOpened(current => {
    const next = new Set(current)
    if (!next.delete(section)) next.add(section)
    return next
  })
  const cancelRef = useRef<HTMLButtonElement>(null)
  const resetRef = useRef<HTMLButtonElement>(null)

  const byId = useMemo(() => new Map((entries ?? []).map(entry => [entry.id, entry])), [entries])
  // One form of each word, in the vocabulary's own order, for the per-word rollup's order and dictionary forms.
  const words = useMemo(() => {
    const found = new Map<string, VocabularyEntry>()
    for (const entry of entries ?? []) if (!found.has(entry.wordId)) found.set(entry.wordId, entry)
    return found
  }, [entries])
  const stats = useMemo(() => {
    if (!entries) return undefined
    const options = deriveVocabularyFilterOptions(entries)
    return computeStatistics({
      progress,
      lookup: id => { const entry = byId.get(id); return entry && { chapter: entry.chapter, wordType: entry.pos, wordId: entry.wordId } },
      chapterOrder: options.chapters,
      wordTypeOrder: options.wordTypes,
      wordOrder: [...words.keys()],
    })
  }, [entries, progress, byId, words])
  const problems = useMemo(() => problemWords(progress, byId, setAside, ACTIVITIES), [progress, byId, setAside])
  const chapterTitles = useMemo(() => entries ? deriveVocabularyFilterOptions(entries).chapterTitles : new Map<string, string>(), [entries])

  const cancel = () => { setConfirming(false); resetRef.current?.focus() }

  useEffect(() => {
    if (!confirming) return
    cancelRef.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirming])

  const confirmReset = async () => {
    setConfirming(false)
    if (await store.resetProgress()) {
      setFailed(false)
      setJustReset(true)
      setProgress(store.progress)
    } else {
      setFailed(true)
    }
  }

  if (!stats) {
    return (
      <section className="card" aria-labelledby="statistics-title">
        <p className="eyebrow">Your progress</p>
        <h2 id="statistics-title">Statistics</h2>
        <p className="empty-state" role="status">Statistics are unavailable because the vocabulary could not be loaded. Please reconnect and try again.</p>
      </section>
    )
  }

  const empty = stats.overall.answered === 0
  return (
    <section className="card" aria-labelledby="statistics-title">
      <p className="eyebrow">Your progress · stored on this device</p>
      <h2 id="statistics-title">Statistics</h2>
      <div role="status">
        {empty && (
          <p className="intro">
            {justReset && 'Progress deleted. '}No answers yet. Complete a review to see your accuracy here.
          </p>
        )}
      </div>
      {failed && <p className="empty-state" role="alert">Progress could not be reset</p>}
      {empty ? (
        <button className="primary-action" onClick={exercises}>Go to Study</button>
      ) : (
        <>
          <p className="intro">First-attempt accuracy: correct answers out of all answered prompts.</p>
          <section className="stat-group" aria-label="Overall">
            <h3>Overall</h3>
            <List groups={[stats.overall]} label={() => 'All answers'} />
          </section>
          <section className="stat-group" aria-label="Problem words">
            <h3>Problem words</h3>
            <p className="note">{`Forms missed at least ${PROBLEM_MIN_MISSES} times in an activity, with fewer than half their answers right. Set one aside to leave it out of that activity’s reviews.`}</p>
            {problems.problems.length === 0 && <p className="stat-empty">None yet.</p>}
            {problems.problems.map(({ activity, forms }) => (
              <FormGroup key={activity} activity={activity} forms={forms} action="Set aside" act={entryId => setFormAside?.(activity, entryId, true)}
                practise={practise && (() => { setCannotPractise(practise(activity, forms.map(form => form.entry.id)) ? undefined : activity) })} cannot={cannotPractise === activity} />
            ))}
          </section>
          {problems.setAside.length > 0 && (
            <section className="stat-group" aria-label="Set aside">
              <h3>Set aside</h3>
              <p className="note">Left out of that activity’s reviews, but still used for wrong choices and accepted answers.</p>
              {problems.setAside.map(({ activity, forms }) => (
                <FormGroup key={activity} activity={activity} forms={forms} action="Put back" act={entryId => setFormAside?.(activity, entryId, false)}
                  practise={practise && (() => { setCannotPractise(practise(activity, forms.map(form => form.entry.id)) ? undefined : `aside:${activity}`) })} cannot={cannotPractise === `aside:${activity}`} />
              ))}
            </section>
          )}
          <Collapsible title="By chapter" summary={plural(stats.chapters.length, 'chapter')} open={opened.has('chapter')} toggle={() => toggle('chapter')}>
            <ChapterList chapters={stats.chapters} titles={chapterTitles} rollups={stats.words} words={words} />
          </Collapsible>
          <Collapsible title="By word type" summary={plural(stats.wordTypes.length, 'word type')} open={opened.has('wordType')} toggle={() => toggle('wordType')}>
            <List groups={stats.wordTypes} label={wordTypeLabel} />
          </Collapsible>
          <Collapsible title="By activity" summary={`${stats.activities.filter(group => group.answered > 0).length} of ${stats.activities.length} practised`} open={opened.has('activity')} toggle={() => toggle('activity')}>
            <List groups={stats.activities} label={activityLabel} />
          </Collapsible>
          <Collapsible title="By challenge level" summary="Meaning only" open={opened.has('level')} toggle={() => toggle('level')}>
            <p className="note lead-note">Counts Meaning answers only.</p>
            <List groups={stats.challengeLevels} label={levelLabel} />
          </Collapsible>
          <Collapsible title="By direction" summary="Meaning only" open={opened.has('direction')} toggle={() => toggle('direction')}>
            <p className="note lead-note">Counts Meaning answers only.</p>
            <List groups={stats.directions} label={directionLabel} />
          </Collapsible>
          {!confirming && <button ref={resetRef} className="secondary-action" onClick={() => { setFailed(false); setJustReset(false); setConfirming(true) }}>Reset progress</button>}
          {confirming && (
            <section className="confirm-panel" role="alertdialog" aria-labelledby="reset-title" aria-describedby="reset-detail">
              <h3 id="reset-title">Delete all progress?</h3>
              <p id="reset-detail">This permanently deletes all saved progress and statistics on this device. It keeps your settings, exercise selection, appearance, any review you can resume, and the saved vocabulary.</p>
              <div className="action-row">
                <button ref={cancelRef} className="secondary-action" onClick={cancel}>Cancel</button>
                <button className="danger-action" onClick={() => { void confirmReset() }}>Delete progress</button>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  )
}

function List({ groups, label }: { groups: readonly AccuracyGroup[]; label: (key: string) => string }) {
  return (
    <ul className="stat-list">
      {groups.map(group => (
        <li key={group.key}>
          <span className="stat-label">{label(group.key)}</span>
          <span className="stat-value">{formatAccuracy(group)}</span>
        </li>
      ))}
    </ul>
  )
}

/** A breakdown behind one row: its title and a short summary, opened to show the figures. */
function Collapsible({ title, summary, open, toggle, children }: { title: string; summary: string; open: boolean; toggle: () => void; children: ReactNode }) {
  const id = `stats-${title.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section className="stat-group collapsible" aria-label={title}>
      <h3>
        <button type="button" className="disclosure-row" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}>
          <span className="disclosure-label">{title}</span>
          <span className="disclosure-value">{summary}</span>
        </button>
      </h3>
      {open && <div className="collapsible-body" id={id}>{children}</div>}
    </section>
  )
}

/** The chapter's name for reading out and for the words list: "Chapter 3, Geography", "Chapter 3", or "No chapter". */
const chapterName = (id: string, title: string | undefined) =>
  /^\d+$/.test(id) ? (title && title !== id ? `Chapter ${id}, ${title}` : `Chapter ${id}`) : title ?? (id || 'No chapter')

/** The chapter's number, as on the Study tiles, and its title. */
function ChapterLabel({ id, title }: { id: string; title: string | undefined }) {
  const numbered = /^\d+$/.test(id)
  const name = numbered ? (title !== id ? title : undefined) : title ?? (id || 'No chapter')
  return (
    <span className="stat-label chapter-label">
      {numbered && <span className="chapter-number">{id}</span>}
      {name && <span>{name}</span>}
    </span>
  )
}

/** One activity's forms in Problem words or Set aside, with Practise these, and Set aside or Put back for each. */
function FormGroup({ activity, forms, action, act, practise, cannot }: {
  activity: Activity
  forms: readonly FormInActivity[]
  action: string
  act: (entryId: string) => void
  practise?: () => void
  cannot: boolean
}) {
  const label = activityLabel(activity)
  return (
    <div className="form-group">
      <div className="form-group-head">
        <h4>{label}</h4>
        {practise && <button type="button" className="text-action" onClick={practise}>{forms.length === 1 ? 'Practise this one' : `Practise these ${forms.length}`}</button>}
      </div>
      {cannot && <p className="note" role="status">{`${label} can’t ask for these forms now, so there is nothing to practise.${usesAnswerBy(activity) ? ' Its Answer by on Study decides which forms it can ask.' : ''}`}</p>}
      <ul className="form-list">
        {forms.map(({ entry, answered, correct }) => {
          const { greek, detail } = describeForm(entry)
          return (
            <li key={entry.id}>
              <span className="form-text">
                <span lang="el" className="missed-greek">{greek}</span>
                <span className="missed-detail">{`${detail} · ${answered ? `${correct} of ${answered} right` : 'no answers yet'}`}</span>
              </span>
              <button type="button" className="text-action" aria-label={`${action}: ${greek}, ${label}`} onClick={() => act(entry.id)}>{action}</button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Each chapter's accuracy, opened to show its words' accuracy in each activity, over all their forms: φίλος,
 * Meaning 90% · Form building 62%. It shows when a word's meaning is known but its forms are not.
 */
function ChapterList({ chapters, titles, rollups, words }: {
  chapters: readonly AccuracyGroup[]
  titles: ReadonlyMap<string, string>
  rollups: readonly WordRollup[]
  words: ReadonlyMap<string, VocabularyEntry>
}) {
  const [open, setOpen] = useState<string>()
  const byChapter = useMemo(() => {
    const grouped = new Map<string, WordRollup[]>()
    for (const rollup of rollups) {
      const chapter = words.get(rollup.wordId)?.chapter ?? ''
      grouped.set(chapter, [...grouped.get(chapter) ?? [], rollup])
    }
    return grouped
  }, [rollups, words])
  return (
    <ul className="stat-list chapter-stats">
      {chapters.map(group => {
        const chapterWords = byChapter.get(group.key) ?? []
        const expanded = open === group.key
        const listId = `chapter-words-${group.key || 'none'}`
        return (
          <li key={group.key}>
            <button type="button" className="chapter-row" aria-label={`${chapterName(group.key, titles.get(group.key))}: ${formatAccuracy(group)}`} aria-expanded={expanded} aria-controls={expanded ? listId : undefined} onClick={() => setOpen(expanded ? undefined : group.key)}>
              <ChapterLabel id={group.key} title={titles.get(group.key)} />
              <span className="stat-value">{formatAccuracy(group)}</span>
            </button>
            {expanded && (
              <ul className="word-stats" id={listId} aria-label={`Words in ${chapterName(group.key, titles.get(group.key))}`}>
                {chapterWords.map(({ wordId, activities: groups }) => {
                  const word = words.get(wordId)
                  return (
                    <li key={wordId}>
                      <span className="stat-label"><span lang="el" className="greek">{word?.wordGreek ?? wordId}</span>{word && <span className="word-meaning">{word.wordEnglish}</span>}</span>
                      <span className="stat-value">{groups.map((activity, index) => (
                        // Each activity's figure stays on one line; a long list wraps between them, after the dot.
                        <Fragment key={activity.key}>{index > 0 && ' '}<span className="word-activity">{`${activityLabel(activity.key)} ${formatShortAccuracy(activity)}${index < groups.length - 1 ? ' ·' : ''}`}</span></Fragment>
                      ))}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}
