import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { seedProgress, settle, stored } from './test/database'
import { openStatGroup, openWords, toggleChapter } from './test/ui'
import type { Activity, AttemptRecord, SavedSession, StorageLike } from './localState'
import { progressFrom } from './test/progress'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

// Expressions are invariable, so each word is one form whose ID is the word's: hello, thanks, yes, no.
const rows = [
  'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,1',
  'thanks,ευχαριστώ,expression,Indeclinable,Base,,ευχαριστώ,,thanks,1',
  'yes,ναι,expression,Indeclinable,Base,,ναι,,yes,1',
  'no,όχι,expression,Indeclinable,Base,,όχι,,no,2',
  'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,2',
]
let sequence = 0
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }

async function mount(storage: StorageLike): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<App storage={storage} loadOptions={{ fetcher: vocabFetcher(rows) }} random={makeRandom()} now={() => new Date('2026-12-20T10:00:00.000Z')} createSessionId={() => `weak-${++sequence}`} />)
  })
  await settle()
  return { root, container }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text || item.getAttribute('aria-label') === text)
const click = async (container: HTMLElement, text: string) => {
  const found = button(container, text)
  if (!found) throw new Error(`no button ${text}`)
  await act(async () => { found.click() })
  await settle()
}
const group = (container: HTMLElement, label: string) => container.querySelector(`[aria-label="${label}"]`)

let attempt = 0
/** `right` right answers and `wrong` wrong ones to one form, in one activity, typed. */
const answers = (entryId: string, right: number, wrong: number, activity: Activity = 'recall'): AttemptRecord[] =>
  [...Array(wrong).fill(false), ...Array(right).fill(true)].map((correct: boolean) => ({
    attemptId: `old:${++attempt}`, sessionId: 'old', entryId, recordedAt: '2026-12-01T10:00:00.000Z', correct,
    challengeLevel: 'loose-answer', direction: 'greek-to-english', source: 'normal-cycle', ...(activity === 'recall' ? {} : { activity }),
  }))

/** hello is a problem word in Meaning (6 misses); thanks and no were missed once; yes never. */
async function seeded(extra: AttemptRecord[] = []) {
  const storage = new MemoryStorage()
  await unmount(await mount(storage))
  await seedProgress(progressFrom([...answers('hello', 0, 6), ...answers('thanks', 1, 1), ...answers('yes', 3, 0), ...answers('no', 0, 1), ...extra]).forms)
  return storage
}
const session = async () => (await stored()).session as SavedSession

afterEach(() => document.body.replaceChildren())

test('Weak words counts the chosen forms missed before, and practises them worst first, graded against the chosen chapters', async () => {
  const { container } = await mount(await seeded())
  const strip = () => container.querySelector('.weak-strip')
  // Every chapter: hello, thanks and no.
  expect(strip()?.textContent).toContain('Weak words in Meaning: 3')
  await toggleChapter(container, '1')
  expect(strip()?.textContent).toContain('Weak words in Meaning: 2')
  expect(strip()?.textContent).toContain('Forms in chapter 1 you have missed before, worst first.')

  await click(container, 'Practise')
  expect(container.querySelector('.review-card')).not.toBeNull()
  const saved = await session()
  expect([...saved.queueEntryIds!].sort()).toEqual(['hello', 'thanks'])
  // The chosen chapter's forms decide wrong choices and accepted answers.
  expect([...saved.eligibleEntryIds].sort()).toEqual(['hello', 'thanks', 'yes'])
  expect(saved.limit).toBe(2)
  // It is not a setup for Start again.
  await click(container, 'Pause')
  expect(container.querySelector('.recent-setups')).toBeNull()
})

test('Weak words takes the worst, up to the session length, and is hidden with nothing missed', async () => {
  const { container } = await mount(await seeded())
  await act(async () => { (container.querySelector('input[name="length"][value="10"]') as HTMLInputElement).click() })
  expect(container.querySelector('.weak-strip')?.textContent).toContain('worst first')
  await toggleChapter(container, '2')
  // Only "no" was missed in chapter 2.
  expect(container.querySelector('.weak-strip')?.textContent).toContain('A form in chapter 2 you have missed before.')
  await act(async () => { (container.querySelector('input[name="activity"][value="spelling"]') as HTMLInputElement).click() })
  expect(container.querySelector('.weak-strip')).toBeNull()
})

test('a problem word can be set aside: it leaves Meaning’s reviews and Weak words, stays set aside after a relaunch, and can be put back', async () => {
  const storage = await seeded()
  let mounted = await mount(storage)
  let { container } = mounted
  expect(container.querySelector('.start-summary')?.textContent).toContain('5 prompts')
  await click(container, 'Statistics')
  const problems = group(container, 'Problem words')!
  expect(problems.textContent).toContain('Meaning')
  expect(problems.textContent).toContain('γεια')
  expect(problems.textContent).toContain('0 of 6 right')
  expect(group(container, 'Set aside')).toBeNull()

  await click(container, 'Set aside: γεια, Meaning')
  expect(group(container, 'Problem words')!.textContent).toContain('None yet.')
  expect(group(container, 'Set aside')!.textContent).toContain('γεια')
  expect((await stored()).setAside).toEqual({ recall: ['hello'] })

  await click(container, 'Study')
  expect(container.querySelector('.start-summary')?.textContent).toContain('4 prompts')
  expect(container.querySelector('.weak-strip')?.textContent).toContain('Weak words in Meaning: 2')
  await click(container, 'Start')
  expect((await session()).queueEntryIds).toEqual(['thanks', 'yes', 'no', 'book:nom.sg.n'])
  // It still decides accepted answers and wrong choices.
  expect((await session()).eligibleEntryIds).toContain('hello')
  await click(container, 'Pause')

  await unmount(mounted)
  mounted = await mount(storage)
  container = mounted.container
  // The review reopens at launch; Pause goes back to Study.
  await click(container, 'Pause')
  await click(container, 'Statistics')
  expect(group(container, 'Set aside')!.textContent).toContain('γεια')
  await click(container, 'Put back: γεια, Meaning')
  expect(group(container, 'Set aside')).toBeNull()
  expect(group(container, 'Problem words')!.textContent).toContain('γεια')
  expect((await stored()).setAside).toBeUndefined()
})

test('with every chosen form set aside, Start says so', async () => {
  const { container } = await mount(await seeded(answers('no', 0, 5)))
  await click(container, 'Statistics')
  await click(container, 'Set aside: όχι, Meaning')
  await click(container, 'Study')
  // Chapter 2's expressions: only όχι.
  await toggleChapter(container, '2')
  await openWords(container)
  const expressions = Array.from(container.querySelectorAll<HTMLButtonElement>('.chip')).find(chip => chip.textContent?.startsWith('Expressions'))!
  await act(async () => { expressions.click() })
  expect(button(container, 'Start')!.disabled).toBe(true)
  expect(container.querySelector('.start-summary')?.textContent).toContain('Every form here is set aside. Put some back in Statistics, or change a choice above.')
  expect(container.querySelector('.weak-strip')).toBeNull()
})

test('Practise these starts a review of the problem words in their activity, over every chapter', async () => {
  const { container } = await mount(await seeded())
  await toggleChapter(container, '2')
  await click(container, 'Statistics')
  await click(container, 'Practise this one')
  expect(container.querySelector('.review-card')).not.toBeNull()
  const saved = await session()
  expect(saved.queueEntryIds).toEqual(['hello'])
  expect(saved.limit).toBe(1)
  expect(saved.selection).toMatchObject({ activity: 'recall', selectedChapters: [] })
  expect([...saved.eligibleEntryIds].sort()).toEqual(['book:acc.pl.n', 'book:acc.sg.n', 'book:gen.pl.n', 'book:gen.sg.n', 'book:nom.pl.n', 'book:nom.sg.n', 'book:voc.pl.n', 'book:voc.sg.n', 'hello', 'no', 'thanks', 'yes'])
})

test('Practise these says so when the activity cannot use the forms now', async () => {
  // Name the form never asks for a dictionary form, whose grammar is always the same.
  const { container } = await mount(await seeded(answers('book:nom.sg.n', 0, 6, 'name')))
  await click(container, 'Statistics')
  const problems = group(container, 'Problem words')!
  const nameTheForm = Array.from(problems.querySelectorAll('.form-group')).find(item => item.querySelector('h4')?.textContent === 'Name the form')!
  expect(nameTheForm.textContent).toContain('το βιβλίο')
  await act(async () => { (nameTheForm.querySelector('.form-group-head button') as HTMLButtonElement).click() })
  expect(nameTheForm.textContent).toContain('Name the form can’t ask for these forms now, so there is nothing to practise.')
  expect(container.querySelector('.review-card')).toBeNull()
})

test('By chapter opens to each word’s forms added up per activity, under the word’s chapter', async () => {
  const { container } = await mount(await seeded([...answers('book:acc.pl.n', 1, 2, 'forms'), ...answers('book:nom.sg.n', 9, 1)]))
  await click(container, 'Statistics')
  const chapters = await openStatGroup(container, 'By chapter')
  expect(chapters.querySelector('.word-stats')).toBeNull()
  const rows = Array.from(chapters.querySelectorAll<HTMLButtonElement>('.chapter-row'))
  // Each chapter shows its number, as on the Study tiles.
  expect(rows.map(row => row.getAttribute('aria-label'))).toEqual(['Chapter 1: 36% (4 of 11)', 'Chapter 2: 71% (10 of 14)'])
  expect(rows.map(row => row.querySelector('.chapter-number')!.textContent)).toEqual(['1', '2'])
  const words = async (row: HTMLButtonElement) => {
    await act(async () => { row.click() })
    return Array.from(chapters.querySelectorAll('.word-stats li')).map(item => item.textContent)
  }
  expect(await words(rows[0])).toEqual([
    'γειαhelloMeaning 0 of 6',
    'ευχαριστώthanksMeaning 1 of 2',
    'ναιyesMeaning 3 of 3',
  ])
  // One chapter is open at a time.
  expect(await words(rows[1])).toEqual([
    'όχιnoMeaning 0 of 1',
    'βιβλίοbookMeaning 90% · Form building 1 of 3',
  ])
  expect(rows[0].getAttribute('aria-expanded')).toBe('false')
})

test('Study marks each chapter’s accuracy with a bar on its tile once it has enough answers', async () => {
  const { container } = await mount(await seeded([...answers('book:acc.pl.n', 1, 2, 'forms'), ...answers('book:nom.sg.n', 9, 1)]))
  const tile = (id: string) => container.querySelector<HTMLButtonElement>(`.chapter-tile[aria-label^="Chapter ${id},"]`)!
  expect(tile('1').querySelector<HTMLElement>('.tile-accuracy')!.style.width).toBe('36%')
  expect(tile('1').getAttribute('aria-label')).toBe('Chapter 1, 1, 3 words, 36% right')
  expect(tile('2').querySelector<HTMLElement>('.tile-accuracy')!.style.width).toBe('71%')
})
