import { useMemo } from 'react'
import type { Activity, ChallengeLevel, CustomFormFeature, FormsPreset, LearnerSettings, PromptDirectionPreference } from '../localState'
import { countStudyOptions, describeChapters, type VocabularyFilterOptions } from '../selection'
import type { VocabularyEntry } from '../vocabulary'
import { ChipGroup, Segmented, toggleValue } from './controls'
import { activities, activityNotes, agreementLevelNotes, answerSummary, customGroupLabels, customValueLabel, directions, formLevelNotes, formsPresets, formsPresetSummary, levelNotes, levels, tagLabel, usesAnswerBy, wordTypeLabel } from './types'

interface StudyProps {
  settings: LearnerSettings
  options: VocabularyFilterOptions
  entries: readonly VocabularyEntry[]
  /** Forms that match the current choices. */
  count: number
  update: (fn: (settings: LearnerSettings) => LearnerSettings) => void
  start: () => void
  /** Present when a valid saved review can be resumed: what it covers. */
  resumable?: string
  resume: () => void
}

const FORMS_NOTES: Record<FormsPreset, string> = {
  dictionary: 'The form the book lists: φίλος, καλός, μιλάω.',
  common: 'Every case but the vocative, in singular and plural; every tense and person.',
  all: 'Every form, including the vocative.',
  custom: 'Choose the grammar to practise. Words with none of it are left out.',
}

/** Shown in the Start bar when the chosen activity can use none of the chosen forms. */
const NOTHING_FOR: Record<Activity, string> = {
  recall: 'Nothing matches. Change a choice above.',
  articles: 'Articles & pronouns needs nouns, or verbs in more than one form. Change a choice above.',
  forms: 'Form building needs words with more than one form, and Forms other than Dictionary. Change a choice above.',
  name: 'Name the form needs words with more than one form, and Forms other than Dictionary. Change a choice above.',
  spelling: 'Spelling needs words with an ι, η, υ, ει, οι, ο, ω, ε or αι sound. Change a choice above.',
  accent: 'Accent needs words of more than one syllable. Change a choice above.',
  agreement: 'Agreement needs adjectives other than the vocative: choose chapters or Words with adjectives. Change a choice above.',
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(value => b.includes(value))
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** "Chapter 5" → "chapter 5" and "All chapters" → "all chapters", to follow "in"; a named chapter keeps its capital. */
const inChapters = (described: string) => /^(All c|C)hapters?\b/.test(described) ? described.charAt(0).toLowerCase() + described.slice(1) : described

export function Study({ settings, options, entries, count, update, start, resumable, resume }: StudyProps) {
  const counts = useMemo(() => countStudyOptions(entries, settings), [entries, settings])
  const chosen = settings.selectedChapters
  const set = <K extends keyof LearnerSettings>(key: K, value: LearnerSettings[K]) => update(s => ({ ...s, [key]: value }))
  const setCustom = (feature: CustomFormFeature, values: readonly string[]) => update(s => ({ ...s, customForms: { ...s.customForms, [feature]: values } }))
  const showLastUsed = settings.lastChapters.length > 0 && !sameSet(settings.lastChapters, chosen)
  const kinds = settings.selectedWordTypes.length ? options.wordTypes.filter(t => settings.selectedWordTypes.includes(t)).map(wordTypeLabel).join(', ') : 'All words'
  const activityLabel = activities.find(item => item.value === settings.activity)?.label ?? ''
  // The whole setup, including the activity and answer mode, which are usually off screen when Start is pressed.
  const setup = [kinds, formsPresetSummary[settings.formsPreset], answerSummary(settings.activity, settings.challengeLevel, settings.promptDirectionPreference), plural(count, 'prompt')]

  return (
    <div className="study">
      {resumable && (
        <div className="resume-strip">
          <p><strong>Resume your review</strong>{resumable}</p>
          <button type="button" className="ghost-action" onClick={resume}>Resume</button>
        </div>
      )}

      <section className="study-section" aria-labelledby="chapters-title">
        <div className="section-head">
          <h2 id="chapters-title">Chapters</h2>
          <div className="section-links">
            {showLastUsed && <button type="button" className="text-action" onClick={() => set('selectedChapters', options.chapters.filter(c => settings.lastChapters.includes(c)))}>Last used</button>}
            {chosen.length > 0 && <button type="button" className="text-action" onClick={() => set('selectedChapters', [])}>Clear</button>}
          </div>
        </div>
        <div className="chapter-grid">
          {options.chapters.map(id => {
            const title = options.chapterTitles.get(id) ?? id
            const numbered = /^\d+$/.test(id)
            const words = counts.chapters.get(id) ?? 0
            return (
              <button
                type="button"
                key={id}
                className={numbered ? 'chapter-tile' : 'chapter-tile named'}
                aria-pressed={chosen.includes(id)}
                aria-label={`${numbered ? `Chapter ${id}, ` : ''}${title}, ${plural(words, 'word')}`}
                onClick={() => set('selectedChapters', toggleValue(chosen, id))}
              >
                <span className="tile-name">{numbered ? id : title}</span>
                <span className="tile-count">{plural(words, 'word')}</span>
              </button>
            )
          })}
        </div>
        <p className="picked" aria-live="polite">
          {chosen.length ? options.chapters.filter(c => chosen.includes(c)).map(c => options.chapterTitles.get(c) ?? c).join(' · ') : 'No chapter chosen, so every chapter is included.'}
        </p>
      </section>

      <section className="study-section" aria-labelledby="forms-title">
        <div className="section-head"><h2 id="forms-title">Forms</h2></div>
        <Segmented legend="Forms" hideLegend name="forms" value={settings.formsPreset} options={formsPresets} change={v => set('formsPreset', v)} />
        <p className="note">{FORMS_NOTES[settings.formsPreset].split(/(φίλος, καλός, μιλάω)/).map((part, i) => i === 1 ? <span lang="el" className="greek" key={i}>{part}</span> : part)}</p>
        {settings.formsPreset === 'custom' && (
          <div className="custom-forms">
            {counts.customGroups.length === 0 && <p className="note">The chosen words have only one form each.</p>}
            {counts.customGroups.map(group => (
              <div className="custom-group" key={group.feature}>
                <p className="field-caption" id={`custom-${group.feature}`}>{customGroupLabels[group.feature]}</p>
                <ChipGroup
                  label={customGroupLabels[group.feature]}
                  options={group.values}
                  selected={settings.customForms[group.feature] ?? []}
                  toggle={v => setCustom(group.feature, toggleValue(settings.customForms[group.feature] ?? [], v))}
                  clear={() => setCustom(group.feature, [])}
                  labelOf={customValueLabel}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="study-section" aria-labelledby="words-title">
        <div className="section-head"><h2 id="words-title">Words</h2></div>
        <ChipGroup
          label="Words"
          options={options.wordTypes.filter(t => (counts.wordTypes.get(t) ?? 0) > 0 || settings.selectedWordTypes.includes(t))}
          selected={settings.selectedWordTypes}
          toggle={v => set('selectedWordTypes', toggleValue(settings.selectedWordTypes, v))}
          clear={() => set('selectedWordTypes', [])}
          count={v => counts.wordTypes.get(v) ?? 0}
          labelOf={wordTypeLabel}
        />
      </section>

      {options.tags.length > 0 && (
        <section className="study-section" aria-labelledby="tags-title">
          <div className="section-head"><h2 id="tags-title">Tags</h2></div>
          <ChipGroup
            label="Tags"
            options={options.tags.filter(t => (counts.tags.get(t) ?? 0) > 0 || settings.selectedTags.includes(t))}
            selected={settings.selectedTags}
            toggle={v => set('selectedTags', toggleValue(settings.selectedTags, v))}
            clear={() => set('selectedTags', [])}
            count={v => counts.tags.get(v) ?? 0}
            labelOf={tagLabel}
          />
        </section>
      )}

      <section className="study-section" aria-labelledby="how-title">
        <div className="section-head"><h2 id="how-title">How to practise</h2></div>
        <Segmented legend="Practise" name="activity" value={settings.activity} options={activities} change={(v: Activity) => set('activity', v)} twoColumns />
        <p className="note">{activityNotes[settings.activity]}</p>
        {/* Articles, Name the form, Spelling and Accent are always answered by tapping, and Form building and Agreement in Greek; these stay saved for Meaning. */}
        {usesAnswerBy(settings.activity) && (
          <>
            <Segmented legend="Answer by" name="level" value={settings.challengeLevel} options={levels} change={(v: ChallengeLevel) => set('challengeLevel', v)} />
            <p className="note">{(settings.activity === 'forms' ? formLevelNotes : settings.activity === 'agreement' ? agreementLevelNotes : levelNotes)[settings.challengeLevel]}</p>
          </>
        )}
        {settings.activity === 'recall' && (
          <Segmented legend="Direction" name="direction" value={settings.promptDirectionPreference} options={directions} change={(v: PromptDirectionPreference) => set('promptDirectionPreference', v)} />
        )}
      </section>

      <div className="start-bar">
        <div className="start-summary" aria-live="polite">
          <strong>{`${activityLabel} in ${inChapters(describeChapters(chosen, options))}`}</strong>
          <span>{count ? setup.filter(Boolean).join(', ') : NOTHING_FOR[settings.activity]}</span>
        </div>
        <button type="button" className="start-action" disabled={!count} onClick={start}>Start</button>
      </div>
    </div>
  )
}
