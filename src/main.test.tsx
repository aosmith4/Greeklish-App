import { act } from 'react'
import { afterEach, expect, test } from 'vitest'
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.body.replaceChildren())
test('renders the Greek Learning App root', async () => {
  const container = document.createElement('div')
  container.id = 'root'
  document.body.append(container)
  await act(async () => { await import('./main') })
  expect(document.querySelector('h1')?.textContent).toBe('Greek Learning App')
})
