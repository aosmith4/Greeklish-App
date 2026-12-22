/**
 * Which entries the Study choices select (chapters, word types, tags and forms), and what Study can offer. What an
 * activity can use of them is decided by `activityEntries` in src/activeReview.ts. No React, DOM or storage.
 */
import { CUSTOM_FORM_FEATURES, type CustomFormFeature, type CustomForms, type FormsPreset, type LearnerSettings } from './localState'
import { FEATURE_VALUES, PARTS_OF_SPEECH } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

export interface VocabularyFilterOptions {
  /** Chapter ids in display order. */
  readonly chapters: readonly string[]
  readonly chapterTitles: ReadonlyMap<string, string>
  /** Parts of speech present in the vocabulary, in a fixed order. */
  readonly wordTypes: readonly string[]
  /** Tags present in the vocabulary, alphabetical. */
  readonly tags: readonly string[]
}

export interface VocabularySelection {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly selectedTags?: readonly string[]
  readonly formsPreset?: FormsPreset
  readonly customForms?: CustomForms
}

/** Derives the choices from the current dataset: chapters in chapters.csv order, then words without a chapter. */
export function deriveVocabularyFilterOptions(entries: readonly VocabularyEntry[]): VocabularyFilterOptions {
  const chapterTitles = new Map<string, string>()
  const order = new Map<string, number>()
  const tags = new Set<string>()
  for (const entry of entries) {
    chapterTitles.set(entry.chapter, entry.chapterTitle)
    order.set(entry.chapter, entry.chapterOrder)
    for (const tag of entry.tags) tags.add(tag)
  }
  const present = new Set(entries.map((entry) => entry.pos))
  return {
    chapters: [...order.keys()].sort((first, second) => order.get(first)! - order.get(second)!),
    chapterTitles,
    wordTypes: PARTS_OF_SPEECH.filter((pos) => present.has(pos)),
    tags: [...tags].sort(),
  }
}

/** Drops saved choices that no longer occur in the refreshed vocabulary. */
export function reconcileVocabularySelection(
  selection: VocabularySelection,
  options: VocabularyFilterOptions,
): Required<Pick<VocabularySelection, 'selectedChapters' | 'selectedWordTypes' | 'selectedTags'>> {
  const keep = (available: readonly string[], chosen: readonly string[] = []) => available.filter((value) => chosen.includes(value))
  return {
    selectedChapters: keep(options.chapters, selection.selectedChapters),
    selectedWordTypes: keep(options.wordTypes, selection.selectedWordTypes),
    selectedTags: keep(options.tags, selection.selectedTags),
  }
}

/**
 * Whether a form is practised under the Custom preset. Only groups with a choice constrain. A form must have at
 * least one constrained group and match every constrained group it has, so choosing "Genitive" and "Past" gives
 * genitive nouns and past verbs, and leaves out words that have neither, such as adverbs.
 */
export function matchesCustomForms(entry: VocabularyEntry, custom: CustomForms): boolean {
  const constrained = CUSTOM_FORM_FEATURES.filter((feature) => (custom[feature]?.length ?? 0) > 0)
  if (constrained.length === 0) return true
  const relevant = constrained.filter((feature) => entry.features[feature] !== undefined)
  return relevant.length > 0 && relevant.every((feature) => custom[feature]!.includes(entry.features[feature]!))
}

/** Whether a form is practised under a forms preset. */
export function matchesFormsPreset(entry: VocabularyEntry, preset: FormsPreset, custom: CustomForms = {}): boolean {
  if (preset === 'dictionary') return entry.isDictionaryForm
  if (preset === 'common') return entry.features.case !== 'voc'
  if (preset === 'custom') return matchesCustomForms(entry, custom)
  return true
}

/** Chapters, word types and tags: the "which words" part of a selection. */
function matchesWords(entry: VocabularyEntry, selection: VocabularySelection, skip?: 'wordTypes' | 'tags'): boolean {
  const { selectedChapters: chapters, selectedWordTypes: wordTypes, selectedTags: tags = [] } = selection
  return (chapters.length === 0 || chapters.includes(entry.chapter))
    && (skip === 'wordTypes' || wordTypes.length === 0 || wordTypes.includes(entry.pos))
    && (skip === 'tags' || tags.length === 0 || entry.tags.some((tag) => tags.includes(tag)))
}

/** Returns entries matching every selected dimension; an empty dimension is unconstrained. */
export function filterEligibleEntries(
  entries: readonly VocabularyEntry[],
  selection: VocabularySelection,
): readonly VocabularyEntry[] {
  const preset = selection.formsPreset ?? 'all'
  return entries.filter((entry) => matchesWords(entry, selection) && matchesFormsPreset(entry, preset, selection.customForms))
}

/** The settings without chapters, word types and tags that are no longer in the vocabulary. */
export function reconcileLearnerSettings(settings: LearnerSettings, options: VocabularyFilterOptions): LearnerSettings {
  const chapters = new Set(options.chapters)
  // A recent setup keeps what still exists; one whose chapters are all gone would quietly become every chapter, so it goes.
  const recentSetups = settings.recentSetups
    .map((setup) => ({ ...setup, ...reconcileVocabularySelection(setup, options) }))
    .filter((setup, index) => setup.selectedChapters.length > 0 || settings.recentSetups[index].selectedChapters.length === 0)
  return { ...settings, ...reconcileVocabularySelection(settings, options), lastChapters: settings.lastChapters.filter((chapter) => chapters.has(chapter)), recentSetups }
}

/** Counts of distinct words, for the Study screen's tiles and chips. */
export interface StudyCounts {
  /** Words per chapter, over the whole vocabulary. */
  readonly chapters: ReadonlyMap<string, number>
  /** Words per word type within the chosen chapters and tags. */
  readonly wordTypes: ReadonlyMap<string, number>
  /** Words per tag within the chosen chapters and word types. */
  readonly tags: ReadonlyMap<string, number>
  /** Custom-preset groups that occur in the chosen words, each with the values that occur, in grammar order. */
  readonly customGroups: readonly { readonly feature: CustomFormFeature; readonly values: readonly string[] }[]
}

export function countStudyOptions(entries: readonly VocabularyEntry[], selection: VocabularySelection): StudyCounts {
  const wordsBy = (key: (entry: VocabularyEntry) => readonly string[], keep: (entry: VocabularyEntry) => boolean) => {
    const sets = new Map<string, Set<string>>()
    for (const entry of entries) {
      if (!keep(entry)) continue
      for (const k of key(entry)) {
        if (!sets.has(k)) sets.set(k, new Set())
        sets.get(k)!.add(entry.wordId)
      }
    }
    return new Map([...sets].map(([k, words]) => [k, words.size]))
  }
  const present = new Map<CustomFormFeature, Set<string>>()
  for (const entry of entries) {
    if (!matchesWords(entry, selection)) continue
    for (const feature of CUSTOM_FORM_FEATURES) {
      const value = entry.features[feature]
      if (value === undefined) continue
      if (!present.has(feature)) present.set(feature, new Set())
      present.get(feature)!.add(value)
    }
  }
  return {
    chapters: wordsBy((entry) => [entry.chapter], () => true),
    wordTypes: wordsBy((entry) => [entry.pos], (entry) => matchesWords(entry, selection, 'wordTypes')),
    tags: wordsBy((entry) => entry.tags, (entry) => matchesWords(entry, selection, 'tags')),
    customGroups: CUSTOM_FORM_FEATURES.filter((feature) => present.has(feature)).map((feature) => ({
      feature,
      values: FEATURE_VALUES[feature].filter((value) => present.get(feature)!.has(value)),
    })),
  }
}

/** "Chapter 5" → "chapter 5" and "All chapters" → "all chapters", to follow "in"; a named chapter keeps its capital. */
export const inChapters = (described: string) => /^(All c|C)hapters?\b/.test(described) ? described.charAt(0).toLowerCase() + described.slice(1) : described

/** "1–3, 5" style ranges for chapter numbers; named chapters are listed by title after them. */
export function describeChapters(chapterIds: readonly string[], options: VocabularyFilterOptions): string {
  if (chapterIds.length === 0) return 'All chapters'
  const ordered = options.chapters.filter((id) => chapterIds.includes(id))
  const numbers = ordered.filter((id) => /^\d+$/.test(id)).map(Number)
  const named = ordered.filter((id) => !/^\d+$/.test(id)).map((id) => options.chapterTitles.get(id) ?? id)
  const runs: string[] = []
  for (let i = 0; i < numbers.length; i += 1) {
    let j = i
    while (numbers[j + 1] === numbers[j] + 1) j += 1
    runs.push(j - i >= 2 ? `${numbers[i]}–${numbers[j]}` : j > i ? `${numbers[i]}, ${numbers[j]}` : `${numbers[i]}`)
    i = j
  }
  const parts = [...(runs.length ? [`${numbers.length > 1 ? 'Chapters' : 'Chapter'} ${runs.join(', ')}`] : []), ...named]
  return parts.join(' and ').replace(/ and (?=.* and )/g, ', ')
}
