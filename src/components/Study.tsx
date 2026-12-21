import { useMemo, useState, type ReactNode } from 'react'
import { chooseActivity, presetUsable, sameSetup, setupOf, usesAnswerBy, type Activity, type RecentSetup, type ChallengeLevel, type CustomFormFeature, type FormsPreset, type LearnerSettings, type PromptDirectionPreference, type SessionLength } from '../localState'
import { countStudyOptions, describeChapters, inChapters, type VocabularyFilterOptions } from '../selection'
import type { VocabularyEntry } from '../vocabulary'
import type { AccuracyGroup } from '../statistics'
import { describeNext, type DailyStudy } from '../dailyStudy'
import { ChipGroup, Segmented, Tiles, toggleValue } from './controls'
import { useGreekVoice } from '../speech'
import { activities, activityNotes, activityTiles, agreementLevelNotes, listeningLevelNotes, answerSummary, customGroupLabels, customValueLabel, directions, formLevelNotes, formsPresets, formsPresetSummary, levelNotes, levels, sessionLengths, tagLabel, wordTypeLabel } from './types'

interface StudyProps {
  settings: LearnerSettings
  options: VocabularyFilterOptions
  entries: readonly VocabularyEntry[]
  /** Forms a review of the current choices queues: those that match, but the ones set aside. */
  count: number
  /** First-attempt accuracy in each chapter, over every activity, as Statistics counts it; shown on the chapter tiles. */
  chapterAccuracy?: ReadonlyMap<string, AccuracyGroup>
  /** True when forms match but every one is set aside in the activity. */
  allSetAside?: boolean
  /** Forms that match the current choices and were missed before in the activity (Weak words). */
  weakCount?: number
  /** Starts a review of the weak forms, worst first. */
  startWeak?: () => void
  /** What is due today in each activity, from every chapter; `undefined` hides Daily Study. */
  daily?: DailyStudy
  /** Today's local day, for when the next forms are due. */
  today?: number
  /** Starts a review of one activity's due forms; false when it can ask none of them now. */
  startDaily?: (activity: Activity) => boolean
  update: (fn: (settings: LearnerSettings) => LearnerSettings) => void
  start: () => void
  /** Applies a recent setup and starts it. */
  startSetup: (setup: RecentSetup) => void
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

/** Why an activity turns a Forms preset off (see UNUSABLE_PRESETS in localState.ts). */
const PRESET_OFF_NOTES: Partial<Record<Activity, string>> = {
  forms: 'Dictionary is off: Form building never asks for the dictionary form, because its prompt shows it.',
  name: 'Dictionary is off: Name the form leaves out the dictionary form, whose grammar is always the same.',
}

/** Shown in the Start bar when the chosen activity can use none of the chosen forms. */
const NOTHING_FOR: Record<Activity, string> = {
  recall: 'Nothing matches. Change a choice above.',
  articles: 'Articles & pronouns needs nouns, or verbs in more than one form. Change a choice above.',
  forms: 'Form building needs words with more than one form, and forms other than the dictionary form. Change a choice above.',
  name: 'Name the form needs words with more than one form, and forms other than the dictionary form. Change a choice above.',
  spelling: 'Spelling needs words with an ι, η, υ, ει, οι, ο, ω, ε or αι sound. Change a choice above.',
  accent: 'Accent needs words of more than one syllable. Change a choice above.',
  agreement: 'Agreement needs adjectives other than the vocative: choose chapters or word types with adjectives. Change a choice above.',
  listening: 'Nothing matches. Change a choice above.',
}

/** Shown in the Start bar when Listening is chosen on a device with no Greek voice. */
const NO_VOICE = 'Listening is off: this device has no Greek voice to play the words. Settings says how to add one.'

/** On the Listening tile, in place of its example, on a device with no Greek voice. */
const NEEDS_VOICE = 'Needs a Greek voice. See Settings.'

/** Shown in the Start bar when forms match but every one is set aside in the activity. */
const ALL_SET_ASIDE = 'Every form here is set aside. Put some back in Statistics, or change a choice above.'

/**
 * One folded option on Study: a row with its name and what is chosen, which opens its controls below it. Closed, the
 * controls stay in the page, hidden, so the row's aria-controls always names them.
 */
function OptionRow({ id, label, value, children }: { id: string; label: string; value: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="disclosure-row option-row" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(was => !was)}>
        <span className="disclosure-label">{label}</span>
        <span className="disclosure-value">{value}</span>
      </button>
      <div className="option-panel" id={`${id}-panel`} hidden={!open}>{children}</div>
    </>
  )
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(value => b.includes(value))
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The Study screen, in the order the choices depend on each other: what to practise, which chapters, which words
 * (word types and tags, folded into one row), which forms, and how to answer. The activity comes first because it
 * decides which Forms presets work and whether Answer by and Direction apply.
 */
export function Study({ settings, options, entries, count, chapterAccuracy, allSetAside = false, weakCount = 0, startWeak, daily, today = 0, startDaily, update, start, startSetup, resumable, resume }: StudyProps) {
  const counts = useMemo(() => countStudyOptions(entries, settings), [entries, settings])
  const [wordsOpen, setWordsOpen] = useState(false)
  // The Daily Study activity whose due forms could not be asked, for the note under it.
  const [dailyFailed, setDailyFailed] = useState<Activity>()
  // Listening needs the device's Greek voice; without one it is turned off, as a Forms preset an activity cannot use.
  const voice = useGreekVoice()
  const listeningOff = settings.activity === 'listening' && !voice
  const tiles = activityTiles.map(tile => tile.value === 'listening' && !voice ? { ...tile, disabled: true, note: NEEDS_VOICE } : tile)
  const chosen = settings.selectedChapters
  const set = <K extends keyof LearnerSettings>(key: K, value: LearnerSettings[K]) => update(s => ({ ...s, [key]: value }))
  const setCustom = (feature: CustomFormFeature, values: readonly string[]) => update(s => ({ ...s, customForms: { ...s.customForms, [feature]: values } }))
  const showLastUsed = settings.lastChapters.length > 0 && !sameSet(settings.lastChapters, chosen)
  const typeNames = options.wordTypes.filter(t => settings.selectedWordTypes.includes(t)).map(wordTypeLabel)
  const tagNames = options.tags.filter(t => settings.selectedTags.includes(t)).map(tagLabel)
  const kinds = typeNames.length ? typeNames.join(', ') : 'All words'
  // The Words row: what the word types and tags allow, so nothing chosen in the closed panel is hidden.
  const wordsSummary = typeNames.length || tagNames.length
    ? capitalise([typeNames.join(', '), tagNames.length ? `tags: ${tagNames.join(', ')}` : ''].filter(Boolean).join('; '))
    : options.tags.length ? 'All word types and tags' : 'All word types'
  const activityLabel = activities.find(item => item.value === settings.activity)?.label ?? ''
  // A review has the session length, or one pass through fewer forms: "20 of 198 prompts", or "12 prompts".
  const prompts = settings.sessionLength && count > settings.sessionLength ? `${settings.sessionLength} of ${plural(count, 'prompt')}` : plural(count, 'prompt')
  // The whole setup, including the answer mode, which is usually off screen when Start is pressed.
  const setup = [kinds, formsPresetSummary[settings.formsPreset], answerSummary(settings.activity, settings.challengeLevel, settings.promptDirectionPreference), prompts]
  // Start again: recent setups other than the one chosen now, two at most so they fit side by side.
  const current = setupOf(settings)
  const recent = settings.recentSetups.filter(setup => !sameSetup(setup, current)).slice(0, 2)
  const describeSetup = (setup: RecentSetup) => [
    describeChapters(setup.selectedChapters, options),
    options.wordTypes.filter(t => setup.selectedWordTypes.includes(t)).map(wordTypeLabel).join(', '),
    setup.selectedTags.length ? `tags: ${options.tags.filter(t => setup.selectedTags.includes(t)).map(tagLabel).join(', ')}` : '',
    formsPresetSummary[setup.formsPreset],
    answerSummary(setup.activity, setup.challengeLevel, setup.promptDirectionPreference),
    setup.sessionLength ? `${setup.sessionLength} prompts` : 'no limit',
  ].filter(Boolean).join(', ')
  const weakWhere = inChapters(describeChapters(chosen, options))
  const weakDetail = weakCount === 1 ? `A form in ${weakWhere} you have missed before.`
    : settings.sessionLength && weakCount > settings.sessionLength ? `Forms in ${weakWhere} you have missed before. A review takes the worst ${settings.sessionLength}.`
      : `Forms in ${weakWhere} you have missed before, worst first.`
  // How to answer's row, in the words of its own controls, short enough for one line: "Choices · Mixed".
  const answerRowValue = [levels.find(level => level.value === settings.challengeLevel)?.label, settings.activity === 'recall' ? directions.find(direction => direction.value === settings.promptDirectionPreference)?.label : undefined].filter(Boolean).join(' · ')
  const presetOffNote = formsPresets.some(preset => !presetUsable(settings.activity, preset.value)) ? PRESET_OFF_NOTES[settings.activity] : undefined

  return (
    <div className="study">
      {resumable && (
        <div className="resume-strip">
          <p><strong>Resume your review</strong>{resumable}</p>
          <button type="button" className="ghost-action" onClick={resume}>Resume</button>
        </div>
      )}

      {daily?.scheduled && startDaily && (
        <section className="study-section" aria-labelledby="daily-title">
          <div className="section-head"><h2 id="daily-title">Daily Study</h2></div>
          {daily.due.length > 0 ? (
            <>
              <div className="daily-activities">
                {daily.due.map(({ activity, count: due }) => {
                  const label = activities.find(item => item.value === activity)?.label ?? activity
                  return (
                    <button type="button" className="daily-activity" key={activity} aria-label={`${label}, ${due} due`} disabled={activity === 'listening' && !voice} onClick={() => setDailyFailed(startDaily(activity) ? undefined : activity)}>
                      <span className="daily-label">{label}</span>
                      <span className="daily-count">{due}</span>
                    </button>
                  )
                })}
              </div>
              <p className="note">{settings.sessionLength
                ? `Forms due for review today, from every chapter. A tap reviews an activity’s ${settings.sessionLength} most overdue; the rest stay due.`
                : 'Forms due for review today, from every chapter. A tap reviews all of an activity’s, most overdue first.'}</p>
              {dailyFailed && <p className="note" role="status">{`${activities.find(item => item.value === dailyFailed)?.label} can’t ask for its due forms now, so there is nothing to review.`}</p>}
            </>
          ) : <p className="note">{`Nothing due today. ${daily.next ? `${describeNext(daily.next, today)}.` : ''}`}</p>}
        </section>
      )}

      {recent.length > 0 && (
        <section className="study-section" aria-labelledby="again-title">
          <div className="section-head"><h2 id="again-title">Start again</h2></div>
          <div className="recent-setups">
            {recent.map(setup => (
              <button type="button" className="recent-setup" key={JSON.stringify(setup)} onClick={() => startSetup(setup)}>
                <span className="recent-activity">{activities.find(item => item.value === setup.activity)?.label}</span>
                <span className="recent-detail">{describeSetup(setup)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {weakCount > 0 && startWeak && !listeningOff && (
        <div className="weak-strip">
          <p>
            <strong>{`Weak words in ${activityLabel}: ${weakCount}`}</strong>
            {weakDetail}
          </p>
          <button type="button" className="ghost-action" onClick={startWeak}>Practise</button>
        </div>
      )}

      <section className="study-section" aria-labelledby="practise-title">
        <div className="section-head"><h2 id="practise-title">Practise</h2></div>
        <p className="note lead-note">{activityNotes[settings.activity]}</p>
        <Tiles legend="Practise" name="activity" value={settings.activity} options={tiles} change={(v: Activity) => update(s => chooseActivity(s, v))} />
      </section>

      <section className="study-section" aria-labelledby="chapters-title">
        <div className="section-head">
          <h2 id="chapters-title">Chapters</h2>
          <div className="section-links">
            {showLastUsed && <button type="button" className="text-action" onClick={() => set('selectedChapters', options.chapters.filter(c => settings.lastChapters.includes(c)))}>Last used</button>}
            {chosen.length > 0 && <button type="button" className="text-action" onClick={() => set('selectedChapters', [])}>Clear</button>}
          </div>
        </div>
        <p className="picked" aria-live="polite">
          {chosen.length ? options.chapters.filter(c => chosen.includes(c)).map(c => options.chapterTitles.get(c) ?? c).join(' · ') : 'No chapter chosen, so every chapter is included.'}
        </p>
        <div className="chapter-grid">
          {options.chapters.map(id => {
            const title = options.chapterTitles.get(id) ?? id
            const numbered = /^\d+$/.test(id)
            const words = counts.chapters.get(id) ?? 0
            const percent = chapterAccuracy?.get(id)?.percent
            return (
              <button
                type="button"
                key={id}
                className={numbered ? 'chapter-tile' : 'chapter-tile named'}
                aria-pressed={chosen.includes(id)}
                aria-label={`${numbered ? `Chapter ${id}, ` : ''}${title}, ${plural(words, 'word')}${percent === undefined ? '' : `, ${percent}% right`}`}
                onClick={() => set('selectedChapters', toggleValue(chosen, id))}
              >
                <span className="tile-name">{numbered ? id : title}</span>
                <span className="tile-count">{plural(words, 'word')}</span>
                {/* A quiet bar along the tile's foot, as long as the accuracy; the figure itself is in the tile's label. */}
                {percent !== undefined && <span className="tile-accuracy" aria-hidden="true" style={{ width: `${percent}%` }} />}
              </button>
            )
          })}
        </div>

        {/* Word types and tags narrow the chosen chapters. Most sessions leave them on All, so they wait behind one row. */}
        <button type="button" className="disclosure-row" aria-expanded={wordsOpen} aria-controls={wordsOpen ? 'words-panel' : undefined} onClick={() => setWordsOpen(open => !open)}>
          <span className="disclosure-label">Words</span>
          <span className="disclosure-value">{wordsSummary}</span>
        </button>
        {wordsOpen && (
          <div className="words-panel" id="words-panel">
            <p className="field-caption">Word types</p>
            <ChipGroup
              label="Word types"
              options={options.wordTypes.filter(t => (counts.wordTypes.get(t) ?? 0) > 0 || settings.selectedWordTypes.includes(t))}
              selected={settings.selectedWordTypes}
              toggle={v => set('selectedWordTypes', toggleValue(settings.selectedWordTypes, v))}
              clear={() => set('selectedWordTypes', [])}
              count={v => counts.wordTypes.get(v) ?? 0}
              labelOf={wordTypeLabel}
            />
            {options.tags.length > 0 && (
              <>
                <p className="field-caption">Tags</p>
                <ChipGroup
                  label="Tags"
                  options={options.tags.filter(t => (counts.tags.get(t) ?? 0) > 0 || settings.selectedTags.includes(t))}
                  selected={settings.selectedTags}
                  toggle={v => set('selectedTags', toggleValue(settings.selectedTags, v))}
                  clear={() => set('selectedTags', [])}
                  count={v => counts.tags.get(v) ?? 0}
                  labelOf={tagLabel}
                />
              </>
            )}
          </div>
        )}
      </section>

      {/*
        Options: the choices most sessions leave as they are, each folded into one row that says what is chosen, as
        the Words row does; the Start bar sums them all up too. Articles, Name the form, Spelling and Accent are
        answered by tapping, so they have no How to answer. Each activity keeps its own Answer by.
      */}
      <section className="study-section" aria-labelledby="options-title">
        <div className="section-head"><h2 id="options-title">Options</h2></div>
        <OptionRow id="forms" label="Forms" value={capitalise(formsPresetSummary[settings.formsPreset])}>
          <Segmented
            legend="Forms"
            hideLegend
            name="forms"
            value={settings.formsPreset}
            options={formsPresets.map(preset => ({ ...preset, disabled: !presetUsable(settings.activity, preset.value) }))}
            change={v => set('formsPreset', v)}
          />
          <p className="note">{FORMS_NOTES[settings.formsPreset].split(/(φίλος, καλός, μιλάω)/).map((part, i) => i === 1 ? <span lang="el" className="greek" key={i}>{part}</span> : part)}</p>
          {presetOffNote && <p className="note">{presetOffNote}</p>}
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
        </OptionRow>
        {usesAnswerBy(settings.activity) && (
          <OptionRow id="answer" label="How to answer" value={answerRowValue}>
            <Segmented legend="Answer by" name="level" value={settings.challengeLevel} options={levels} change={(v: ChallengeLevel) => set('challengeLevel', v)} />
            <p className="note">{(settings.activity === 'forms' ? formLevelNotes : settings.activity === 'agreement' ? agreementLevelNotes : settings.activity === 'listening' ? listeningLevelNotes : levelNotes)[settings.challengeLevel]}</p>
            {settings.activity === 'recall' && (
              <Segmented legend="Direction" name="direction" value={settings.promptDirectionPreference} options={directions} change={(v: PromptDirectionPreference) => set('promptDirectionPreference', v)} />
            )}
          </OptionRow>
        )}
        <OptionRow id="length" label="Session length" value={settings.sessionLength ? plural(settings.sessionLength, 'prompt') : 'No limit'}>
          <Segmented legend="Session length" hideLegend name="length" value={String(settings.sessionLength)} options={sessionLengths} change={v => set('sessionLength', Number(v) as SessionLength)} />
          <p className="note">{settings.sessionLength
            ? 'A review ends after this many prompts and lists what you missed, ready to practise again. Missed forms come back during it and count as prompts.'
            : 'A review goes on until you end it.'}</p>
        </OptionRow>
      </section>

      <div className="start-bar">
        <div className="start-summary" aria-live="polite">
          <strong>{`${activityLabel} in ${inChapters(describeChapters(chosen, options))}`}</strong>
          <span>{listeningOff ? NO_VOICE : count ? setup.filter(Boolean).join(', ') : allSetAside ? ALL_SET_ASIDE : NOTHING_FOR[settings.activity]}</span>
        </div>
        <button type="button" className="start-action" disabled={!count || listeningOff} onClick={start}>Start</button>
      </div>
    </div>
  )
}
