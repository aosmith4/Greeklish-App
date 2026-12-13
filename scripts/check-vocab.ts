// Validates public/vocab/chapters.csv, words.csv and forms.csv. Run with `npm run check-vocab`.
// Exits with status 1 when any problem is found, so CI blocks a deploy with bad vocabulary.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readVocabularyData } from '../src/vocab/vocabularyData.ts'

const dir = fileURLToPath(new URL('../public/vocab/', import.meta.url))
const result = readVocabularyData(readFileSync(`${dir}chapters.csv`, 'utf8'), readFileSync(`${dir}words.csv`, 'utf8'), readFileSync(`${dir}forms.csv`, 'utf8'))

for (const issue of result.issues) {
  console.error(`${issue.file}.csv${issue.line ? `:${issue.line}` : ''}  ${issue.message}`)
}
if (result.issues.length) {
  console.error(`\n${result.issues.length} problem(s) found.`)
  process.exit(1)
}
console.log(`Vocabulary OK: ${result.chapters.length} chapters, ${result.words.length} words, ${result.forms.length} forms.`)
