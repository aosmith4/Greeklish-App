import type { ChallengeLevel, LearnerSettings, PromptDirectionPreference } from '../localState'
import type { deriveVocabularyFilterOptions } from '../selection'
import { Group, Select, toggleValue } from './controls'
import { directions, levels } from './types'

interface ExercisesProps {
  settings: LearnerSettings
  options: ReturnType<typeof deriveVocabularyFilterOptions>
  count: number
  update: (fn: (settings: LearnerSettings) => LearnerSettings) => void
  start: () => void
}

export function Exercises({ settings, options, count, update, start }: ExercisesProps) {
  return (
    <section className="card" aria-labelledby="selection-title">
      <p className="eyebrow">Exercise selection</p>
      <h2 id="selection-title">Choose what to practise</h2>
      <p className="intro">Leave either list empty to include every value in that dimension.</p>
      <Group title="Chapters" options={options.chapters} selected={settings.selectedChapters} toggle={v => update(s => ({ ...s, selectedChapters: toggleValue(s.selectedChapters, v) }))} />
      <Group title="Word types" options={options.wordTypes} selected={settings.selectedWordTypes} toggle={v => update(s => ({ ...s, selectedWordTypes: toggleValue(s.selectedWordTypes, v) }))} />
      <Select label="Challenge level" value={settings.challengeLevel} options={levels} change={v => update(s => ({ ...s, challengeLevel: v as ChallengeLevel }))} />
      <Select label="Prompt direction" value={settings.promptDirectionPreference} options={directions} change={v => update(s => ({ ...s, promptDirectionPreference: v as PromptDirectionPreference }))} />
      <p className="eligible-count" aria-live="polite"><strong>{count}</strong> eligible {count === 1 ? 'entry' : 'entries'}</p>
      {count === 0 && <p className="empty-state" role="status">No entries match this combination yet. Adjust either filter to continue.</p>}
      <button className="primary-action" disabled={!count} onClick={start}>{count ? 'Begin review' : 'Review unavailable'}</button>
    </section>
  )
}
