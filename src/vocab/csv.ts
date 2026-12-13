/** RFC 4180 CSV reading and writing, shared by the app and the vocabulary scripts. Free of browser and Node APIs. */

export interface CsvSyntaxDiagnostic {
  readonly code: 'csv-syntax'
  readonly message: string
}

/** Parses CSV text into rows of fields. A leading byte-order mark is ignored; blank rows are kept. */
export function parseCsv(input: string): { readonly rows: readonly string[][] } | { readonly diagnostic: CsvSyntaxDiagnostic } {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let afterQuote = false
  let rowStarted = false
  const csv = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input

  const finishRow = () => { row.push(field); rows.push(row); row = []; field = ''; rowStarted = false; afterQuote = false }
  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index]
    if (quoted) {
      if (character === '"') {
        if (csv[index + 1] === '"') { field += '"'; index += 1 } else { quoted = false; afterQuote = true }
      } else field += character
      continue
    }
    if (afterQuote) {
      if (character === ',') { row.push(field); field = ''; afterQuote = false; rowStarted = true; continue }
      if (character === '\r' && csv[index + 1] === '\n') { finishRow(); index += 1; continue }
      if (character === '\n') { finishRow(); continue }
      return { diagnostic: { code: 'csv-syntax', message: `Invalid character after closing quote at character ${index + 1}.` } }
    }
    if (character === '"') {
      if (field.length !== 0) return { diagnostic: { code: 'csv-syntax', message: `Unexpected quote in an unquoted field at character ${index + 1}.` } }
      quoted = true; rowStarted = true; continue
    }
    if (character === ',') { row.push(field); field = ''; rowStarted = true; continue }
    if (character === '\r' && csv[index + 1] === '\n') { finishRow(); index += 1; continue }
    if (character === '\n') { finishRow(); continue }
    field += character; rowStarted = true
  }
  if (quoted) return { diagnostic: { code: 'csv-syntax', message: 'CSV ended before a quoted field was closed.' } }
  if (rowStarted || row.length > 0 || field.length > 0) finishRow()
  return { rows }
}

/** Serializes rows as CSV with LF line endings, quoting only fields that need it. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const quote = (field: string) => /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field
  return rows.map((row) => row.map(quote).join(',')).join('\n') + '\n'
}
