import { describe, expect, test } from 'vitest'
import { diffAnswer, type DiffPart } from './answerDiff'

/** Changed parts in brackets: "των μπιρ[ο]ν". */
const marked = (parts: readonly DiffPart[] | undefined) => parts?.map(part => (part.changed ? `[${part.text}]` : part.text)).join('')

describe('letter-by-letter marking of a typed answer', () => {
  test('marks a wrong letter in both rows; Typing forgives the accent, Exact typing does not', () => {
    const typing = diffAnswer('των μπιρον', ['των μπιρών'], 'loose-answer')
    expect(marked(typing?.typed)).toBe('των μπιρ[ο]ν')
    expect(marked(typing?.expected)).toBe('των μπιρ[ώ]ν')
    // ω without its accent is right in Typing, so nothing is marked; in Exact typing the accent is the mistake.
    expect(marked(diffAnswer('των μπιρων', ['των μπιρών'], 'loose-answer')?.typed)).toBe('των μπιρων')
    expect(marked(diffAnswer('των μπιρων', ['των μπιρών'], 'strict-answer')?.expected)).toBe('των μπιρ[ώ]ν')
  })

  test('marks a missing article in the expected row, and extra letters in the typed row', () => {
    expect(marked(diffAnswer('φίλους', ['τους φίλους'], 'strict-answer')?.expected)).toBe('[τους ]φίλους')
    expect(marked(diffAnswer('τους φίλουςς', ['τους φίλους'], 'strict-answer')?.typed)).toBe('τους φίλους[ς]')
  })

  test('ignores case, punctuation and extra spaces; a final σ counts only in Exact typing', () => {
    expect(marked(diffAnswer('  Τους   φίλους! ', ['τους φίλους'], 'strict-answer')?.typed)).toBe('Τους φίλους')
    expect(marked(diffAnswer('τους φίλουσ', ['τους φίλους'], 'loose-answer')?.typed)).toBe('τους φίλουσ')
    expect(marked(diffAnswer('τους φίλουσ', ['τους φίλους'], 'strict-answer')?.typed)).toBe('τους φίλου[σ]')
  })

  test('marks against the closest accepted answer, and gives nothing for an empty answer', () => {
    const diff = diffAnswer('μιλησαν', ['εμείς μιλήσαμε', 'μιλήσαμε'], 'loose-answer')
    expect(marked(diff?.expected)).toBe('μιλήσα[με]')
    expect(marked(diff?.typed)).toBe('μιλησα[ν]')
    expect(diffAnswer('  ', ['μιλήσαμε'], 'loose-answer')).toBeUndefined()
  })
})
