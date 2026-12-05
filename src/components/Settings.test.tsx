import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { Settings } from './Settings'
import { initialVocabularyLoadState } from '../vocabulary'
import { buildInfo, formatBuildMarker } from '../buildInfo'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())

const render = async (updateState?: { waiting: boolean; applying: boolean; failed: boolean }) => {
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => { createRoot(container).render(<Settings appearance="system" status={initialVocabularyLoadState} update={() => undefined} updateState={updateState} />) })
  return container
}

test('shows the build marker; Vitest uses the safe default', async () => {
  expect(buildInfo).toEqual({ version: '0.0.0-test', builtAt: '1970-01-01T00:00:00.000Z', label: '' })
  const container = await render()
  expect(container.querySelector('.build-marker')!.textContent).toBe(`Version ${formatBuildMarker()}`)
  expect(formatBuildMarker({ version: '1.2.3', builtAt: 'T', label: 'v2' })).toBe('1.2.3 (v2), built T')
})

test('shows Update ready only when a worker is waiting', async () => {
  expect((await render({ waiting: false, applying: false, failed: false })).querySelector('.update-status')!.textContent).toBe('No update waiting.')
  document.body.replaceChildren()
  expect((await render({ waiting: true, applying: false, failed: false })).querySelector('.update-status')!.textContent).toContain('Update ready')
})
