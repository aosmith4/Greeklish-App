import { act } from 'react'

/** The radio for `value` in the segmented control whose legend is `legend` ("Answer by", "Direction", "Forms"…). */
export function radioFor(container: HTMLElement, legend: string, value: string): HTMLInputElement {
  const group = Array.from(container.querySelectorAll('fieldset')).find(fieldset => fieldset.querySelector('legend')?.textContent === legend)
  const input = group?.querySelector(`input[value="${value}"]`) as HTMLInputElement | null
  if (!input) throw new Error(`no option ${value} in ${legend}`)
  return input
}

export async function chooseOption(container: HTMLElement, legend: string, value: string) {
  await act(async () => { radioFor(container, legend, value).click() })
}

/** The Study screen's tile for a chapter, found by its title (or number). */
export function chapterTile(container: HTMLElement, title: string): HTMLButtonElement {
  const tile = Array.from(container.querySelectorAll<HTMLButtonElement>('.chapter-tile')).find(button => (button.getAttribute('aria-label') ?? '').split(', ').includes(title))
  if (!tile) throw new Error(`no chapter tile ${title}`)
  return tile
}

export async function toggleChapter(container: HTMLElement, title: string) {
  await act(async () => { chapterTile(container, title).click() })
}

/** Opens the Study screen's Words row, which holds the word-type and tag chips. */
export async function openWords(container: HTMLElement) {
  const row = container.querySelector<HTMLButtonElement>('.disclosure-row')
  if (!row) throw new Error('no Words row')
  if (row.getAttribute('aria-expanded') !== 'true') await act(async () => { row.click() })
}

/** Opens one of the Statistics breakdowns ("By chapter", "By activity"…) and returns what it shows when open. */
export async function openStatGroup(container: HTMLElement, label: string): Promise<HTMLElement> {
  const row = container.querySelector<HTMLButtonElement>(`[aria-label="${label}"] .disclosure-row`)
  if (!row) throw new Error(`no ${label} row`)
  if (row.getAttribute('aria-expanded') !== 'true') await act(async () => { row.click() })
  return container.querySelector<HTMLElement>(`[aria-label="${label}"] .collapsible-body`)!
}
