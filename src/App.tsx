import { useEffect, useState } from 'react'
import {
  defaultLearnerSettings,
  loadSettings,
  saveSettings,
  type ChallengeLevel,
  type LearnerSettings,
  type PromptDirectionPreference,
  type StorageLike,
} from './localState'
import { deriveVocabularyFilterOptions, filterEligibleEntries, reconcileLearnerSettings } from './selection'
import { initialVocabularyLoadState, loadVocabulary, type LoadVocabularyOptions, type VocabularyLoadState } from './vocabulary'

export interface AppProps {
  readonly storage?: StorageLike
  readonly loadOptions?: LoadVocabularyOptions
}

const challengeLevels: readonly { readonly value: ChallengeLevel; readonly label: string }[] = [
  { value: 'multiple-choice', label: 'Multiple Choice' },
  { value: 'loose-answer', label: 'Loose Answer' },
  { value: 'strict-answer', label: 'Strict Answer' },
]
const promptDirections: readonly { readonly value: PromptDirectionPreference; readonly label: string }[] = [
  { value: 'english-to-greek', label: 'English to Greek' },
  { value: 'greek-to-english', label: 'Greek to English' },
  { value: 'random', label: 'Random' },
]

export function App({ storage, loadOptions }: AppProps) {
  const [content, setContent] = useState<VocabularyLoadState>(initialVocabularyLoadState)
  const [settings, setSettings] = useState<LearnerSettings>(() => loadSettings(storage))

  useEffect(() => {
    let active = true
    void loadVocabulary({ ...loadOptions, storage: loadOptions?.storage ?? storage }).then((next) => {
      if (!active) return
      setContent(next)
      if (next.status === 'network-data' || next.status === 'cached-fallback') {
        const reconciled = reconcileLearnerSettings(loadSettings(storage), deriveVocabularyFilterOptions(next.dataset.entries))
        setSettings(reconciled)
        // Reconciliation follows a valid data load, never a render.
        if (!sameSettings(reconciled, loadSettings(storage))) saveSettings(reconciled, storage)
      }
    })
    return () => { active = false }
  }, [loadOptions, storage])

  const updateSettings = (update: (current: LearnerSettings) => LearnerSettings) => {
    setSettings((current) => {
      const next = update(current)
      saveSettings(next, storage)
      return next
    })
  }

  if (content.status === 'loading') return <Shell><Status title="Loading vocabulary" detail="Preparing your available exercise selection." /></Shell>
  if (content.status === 'first-load-failure') return <Shell><Status title="Vocabulary unavailable" detail="Vocabulary could not be loaded and no saved vocabulary is available. Please reconnect and try again." /></Shell>

  const options = deriveVocabularyFilterOptions(content.dataset.entries)
  const eligibleCount = filterEligibleEntries(content.dataset.entries, settings).length
  return <Shell>
    {content.status === 'cached-fallback' && <p className="content-status" role="status">Using saved vocabulary while the latest update is unavailable.</p>}
    <section aria-labelledby="selection-title" className="selection-card">
      <p className="eyebrow">Exercise selection</p>
      <h2 id="selection-title">Choose what to practise</h2>
      <p className="intro">Leave either list empty to include every value in that dimension.</p>
      <OptionGroup title="Chapters" options={options.chapters} selected={settings.selectedChapters} onToggle={(label) => updateSettings((current) => ({ ...current, selectedChapters: toggle(current.selectedChapters, label) }))} />
      <OptionGroup title="Word types" options={options.wordTypes} selected={settings.selectedWordTypes} onToggle={(label) => updateSettings((current) => ({ ...current, selectedWordTypes: toggle(current.selectedWordTypes, label) }))} />
      <label className="field-label">Challenge level<select aria-label="Challenge level" value={settings.challengeLevel} onChange={(event) => updateSettings((current) => ({ ...current, challengeLevel: event.target.value as ChallengeLevel }))}>{challengeLevels.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className="field-label">Prompt direction<select aria-label="Prompt direction" value={settings.promptDirectionPreference} onChange={(event) => updateSettings((current) => ({ ...current, promptDirectionPreference: event.target.value as PromptDirectionPreference }))}>{promptDirections.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <p className="eligible-count" aria-live="polite"><strong>{eligibleCount}</strong> eligible {eligibleCount === 1 ? 'entry' : 'entries'}</p>
      {eligibleCount === 0 && <p className="empty-state" role="status">No entries match this combination yet. Adjust either filter to continue.</p>}
    </section>
  </Shell>
}

function Shell({ children }: { readonly children: React.ReactNode }) {
  return <div className="app-shell"><header className="site-header"><p className="eyebrow">Offline-first companion</p><h1>Greek Learning App</h1></header><main>{children}</main></div>
}

function Status({ title, detail }: { readonly title: string; readonly detail: string }) {
  return <section className="selection-card" aria-live="polite"><h2>{title}</h2><p className="intro">{detail}</p></section>
}

function OptionGroup({ title, options, selected, onToggle }: { readonly title: string; readonly options: readonly string[]; readonly selected: readonly string[]; readonly onToggle: (label: string) => void }) {
  return <fieldset className="option-group"><legend>{title}</legend><div className="option-list">{options.map((option) => <label className="check-option" key={option}><input type="checkbox" checked={selected.includes(option)} onChange={() => onToggle(option)} />{option}</label>)}</div></fieldset>
}

function toggle(values: readonly string[], value: string): readonly string[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value]
}

function sameSettings(first: LearnerSettings, second: LearnerSettings): boolean {
  return first.challengeLevel === second.challengeLevel
    && first.promptDirectionPreference === second.promptDirectionPreference
    && first.appearancePreference === second.appearancePreference
    && first.selectedChapters.length === second.selectedChapters.length
    && first.selectedWordTypes.length === second.selectedWordTypes.length
    && first.selectedChapters.every((item, index) => item === second.selectedChapters[index])
    && first.selectedWordTypes.every((item, index) => item === second.selectedWordTypes[index])
}

export { defaultLearnerSettings }
