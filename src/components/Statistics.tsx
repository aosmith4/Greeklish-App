import { useEffect, useMemo, useRef, useState } from 'react'
import type { LearnerStore } from '../learnerStore'
import type { ProgressTotals } from '../localState'
import { deriveVocabularyFilterOptions } from '../selection'
import { computeStatistics, formatAccuracy, type AccuracyGroup } from '../statistics'
import type { VocabularyEntry } from '../vocabulary'
import { activities, directions, levels, wordTypeLabel } from './types'

interface StatisticsProps {
  /** The current vocabulary entries, or `undefined` when no vocabulary is available. */
  entries: readonly VocabularyEntry[] | undefined
  store: LearnerStore
  exercises: () => void
}

const levelLabel = (key: string) => levels.find(level => level.value === key)?.label ?? key
const activityLabel = (key: string) => activities.find(activity => activity.value === key)?.label ?? key
const directionLabel = (key: string) => directions.find(direction => direction.value === key)?.label ?? key

/** Every number here is derived from the progress in memory when the view opens, and after a reset. */
export function Statistics({ entries, store, exercises }: StatisticsProps) {
  const [progress, setProgress] = useState<ProgressTotals>(() => store.progress)
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState(false)
  const [justReset, setJustReset] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const resetRef = useRef<HTMLButtonElement>(null)

  const stats = useMemo(() => {
    if (!entries) return undefined
    const byId = new Map(entries.map(entry => [entry.id, entry]))
    const options = deriveVocabularyFilterOptions(entries)
    return computeStatistics({
      progress,
      lookup: id => { const entry = byId.get(id); return entry && { chapter: entry.chapter, wordType: entry.pos } },
      chapterOrder: options.chapters,
      wordTypeOrder: options.wordTypes,
    })
  }, [entries, progress])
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
          <Table title="Overall" groups={[stats.overall]} label={() => 'All answers'} />
          <Table title="By chapter" groups={stats.chapters} label={key => chapterTitles.get(key) ?? key} />
          <Table title="By word type" groups={stats.wordTypes} label={wordTypeLabel} />
          <Table title="By activity" groups={stats.activities} label={activityLabel} />
          <p className="note">Challenge level and direction count Meaning answers only.</p>
          <Table title="By challenge level" groups={stats.challengeLevels} label={levelLabel} />
          <Table title="By direction" groups={stats.directions} label={directionLabel} />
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

function Table({ title, groups, label }: { title: string; groups: readonly AccuracyGroup[]; label: (key: string) => string }) {
  return (
    <section className="stat-group" aria-label={title}>
      <h3>{title}</h3>
      <ul className="stat-list">
        {groups.map(group => (
          <li key={group.key}>
            <span className="stat-label">{label(group.key)}</span>
            <span className="stat-value">{formatAccuracy(group)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
