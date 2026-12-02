import type { LearnerSettings } from './localState'
import type { VocabularyEntry } from './vocabulary'

export interface VocabularyFilterOptions {
  readonly chapters: readonly string[]
  readonly wordTypes: readonly string[]
}

export interface VocabularySelection {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
}

/** Derives deterministic, source-label-preserving choices from the current dataset. */
export function deriveVocabularyFilterOptions(entries: readonly VocabularyEntry[]): VocabularyFilterOptions {
  return {
    chapters: uniqueSorted(entries.map((entry) => entry.Chapter)),
    wordTypes: uniqueSorted(entries.map((entry) => entry.Type)),
  }
}

/** Drops saved choices that no longer occur in the refreshed vocabulary. */
export function reconcileVocabularySelection(
  selection: VocabularySelection,
  options: VocabularyFilterOptions,
): VocabularySelection {
  const chapters = new Set(options.chapters)
  const wordTypes = new Set(options.wordTypes)
  return {
    selectedChapters: uniqueSorted(selection.selectedChapters.filter((chapter) => chapters.has(chapter))),
    selectedWordTypes: uniqueSorted(selection.selectedWordTypes.filter((wordType) => wordTypes.has(wordType))),
  }
}

/** Returns entries matching both selected dimensions; an empty dimension is unconstrained. */
export function filterEligibleEntries(
  entries: readonly VocabularyEntry[],
  selection: VocabularySelection,
): readonly VocabularyEntry[] {
  const chapters = new Set(selection.selectedChapters)
  const wordTypes = new Set(selection.selectedWordTypes)
  return entries.filter((entry) =>
    (chapters.size === 0 || chapters.has(entry.Chapter))
      && (wordTypes.size === 0 || wordTypes.has(entry.Type)),
  )
}

export function reconcileLearnerSettings(settings: LearnerSettings, options: VocabularyFilterOptions): LearnerSettings {
  return { ...settings, ...reconcileVocabularySelection(settings, options) }
}

function uniqueSorted(labels: readonly string[]): readonly string[] {
  return [...new Set(labels)].sort((first, second) => first < second ? -1 : first > second ? 1 : 0)
}
