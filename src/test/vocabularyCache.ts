import type { VocabularyCache, VocabularyCacheRecord } from '../vocabulary'

/** The vocabulary copy kept in memory, as the database keeps it (see src/database.ts). */
export class MemoryVocabularyCache implements VocabularyCache {
  record: unknown
  writes = 0
  async read(): Promise<unknown> { return this.record }
  async write(record: VocabularyCacheRecord): Promise<boolean> {
    this.writes += 1
    this.record = structuredClone(record)
    return true
  }
  /** Stores what was read from somewhere else, valid or not. */
  setRaw(text: string): void {
    try { this.record = JSON.parse(text) } catch { this.record = text }
  }
  /** Exactly what is stored, for byte-for-byte comparisons; null when nothing is. */
  serialized(): string | null {
    return this.record === undefined ? null : JSON.stringify(this.record)
  }
}
