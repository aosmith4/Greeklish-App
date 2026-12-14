import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { createReviewPrompt } from '../reviewEngine'
import type { VocabularyEntry } from '../vocabulary'
import { testEntry } from '../test/vocabFixture'
import type { HintPreference } from '../localState'
import { Review } from './Review'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())

const noun = (id: string, greek: string, english: string, features: VocabularyEntry['features']) =>
  testEntry(`filos:${id}`, { wordId: 'filos', wordGreek: 'φίλος', wordEnglish: 'friend', pos: 'noun', greek, english, features, isDictionaryForm: id === 'nom.sg.m' })
const nomSg = noun('nom.sg.m', 'φίλος', 'friend', { case: 'nom', number: 'sg', gender: 'm' })
const accSg = noun('acc.sg.m', 'φίλο', 'friend', { case: 'acc', number: 'sg', gender: 'm' })
const genPl = noun('gen.pl.m', 'φίλων', 'of the friends', { case: 'gen', number: 'pl', gender: 'm' })
const forms = [nomSg, accSg, genPl]

async function render(entry: VocabularyEntry, hintPreference: HintPreference) {
  const prompt = createReviewPrompt(entry, forms, 'loose-answer', 'english-to-greek')
  const container = document.createElement('div')
  document.body.append(container)
  const noop = () => {}
  await act(async () => {
    createRoot(container).render(<Review prompt={prompt} answer="" hintSeen setAnswer={noop} onHint={noop} submit={noop} choose={noop} next={noop} exercises={noop} hintPreference={hintPreference} />)
  })
  return container
}

test('in tap mode an optional hint waits behind a button', async () => {
  const container = await render(genPl, 'tap')
  expect(container.querySelector('.form-hint')).toBeNull()
  const button = [...container.querySelectorAll('button')].find(b => b.textContent === 'Show hint') as HTMLButtonElement
  await act(async () => { button.click() })
  expect(container.querySelector('.form-hint')?.textContent).toBe('gen. pl.')
  expect(container.querySelector('.form-hint abbr')?.getAttribute('title')).toBe('genitive plural')
})

test('a required hint is shown even in tap mode', async () => {
  const container = await render(accSg, 'tap')
  expect(container.querySelector('.form-hint')?.textContent).toBe('acc. sg.')
  expect(container.textContent).not.toContain('Show hint')
})

test('in always mode an optional hint is shown at once', async () => {
  const container = await render(genPl, 'always')
  expect(container.querySelector('.form-hint')?.textContent).toBe('gen. pl.')
})

test('a tap spells the grammar label out, and another tap shortens it again', async () => {
  const container = await render(genPl, 'always')
  const label = () => container.querySelector('.form-hint .grammar-label') as HTMLButtonElement
  await act(async () => { label().click() })
  expect(container.querySelector('.form-hint')?.textContent).toBe('genitive plural')
  await act(async () => { label().click() })
  expect(container.querySelector('.form-hint')?.textContent).toBe('gen. pl.')
})
