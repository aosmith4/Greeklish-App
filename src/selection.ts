import type { FormsPreset, LearnerSettings } from './localState'
import { PARTS_OF_SPEECH } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

export interface VocabularyFilterOptions {
  /** Chapter ids in display order. */
  readonly chapters: readonly string[]
  readonly chapterTitles: ReadonlyMap<string, string>
  /** Parts of speech present in the vocabulary, in a fixed order. */
  readonly wordTypes: readonly string[]
}

export interface VocabularySelection {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly formsPreset?: FormsPreset
}

/** Derives the choices from the current dataset: chapters in chapters.csv order, then words without a chapter. */
export function deriveVocabularyFilterOptions(entries: readonly VocabularyEntry[]): VocabularyFilterOptions {
  const chapterTitles = new Map<string, string>()
  const order = new Map<string, number>()
  for (const entry of entries) {
    chapterTitles.set(entry.chapter, entry.chapterTitle)
    order.set(entry.chapter, entry.chapterOrder)
  }
  const present = new Set(entries.map((entry) => entry.pos))
  return {
    chapters: [...order.keys()].sort((first, second) => order.get(first)! - order.get(second)!),
    chapterTitles,
    wordTypes: PARTS_OF_SPEECH.filter((pos) => present.has(pos)),
  }
}

/** Drops saved choices that no longer occur in the refreshed vocabulary. */
export function reconcileVocabularySelection(
  selection: VocabularySelection,
  options: VocabularyFilterOptions,
): Pick<VocabularySelection, 'selectedChapters' | 'selectedWordTypes'> {
  const chapters = new Set(options.chapters)
  const wordTypes = new Set(options.wordTypes)
  return {
    selectedChapters: options.chapters.filter((chapter) => chapters.has(chapter) && selection.selectedChapters.includes(chapter)),
    selectedWordTypes: options.wordTypes.filter((wordType) => wordTypes.has(wordType) && selection.selectedWordTypes.includes(wordType)),
  }
}

/** Whether a form is practised under a forms preset. */
export function matchesFormsPreset(entry: VocabularyEntry, preset: FormsPreset): boolean {
  if (preset === 'dictionary') return entry.isDictionaryForm
  if (preset === 'common') return entry.features.case !== 'voc'
  return true
}

/** Returns entries matching every selected dimension; an empty dimension is unconstrained. */
export function filterEligibleEntries(
  entries: readonly VocabularyEntry[],
  selection: VocabularySelection,
): readonly VocabularyEntry[] {
  const chapters = new Set(selection.selectedChapters)
  const wordTypes = new Set(selection.selectedWordTypes)
  const preset = selection.formsPreset ?? 'all'
  return entries.filter((entry) =>
    (chapters.size === 0 || chapters.has(entry.chapter))
      && (wordTypes.size === 0 || wordTypes.has(entry.pos))
      && matchesFormsPreset(entry, preset),
  )
}

export function reconcileLearnerSettings(settings: LearnerSettings, options: VocabularyFilterOptions): LearnerSettings {
  return { ...settings, ...reconcileVocabularySelection(settings, options) }
}
