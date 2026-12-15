import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import './styles.css'
import { App } from './App'
import { launchApp } from './launch'
import { getDefaultPwaUpdate } from './pwaUpdate'
import { watchKeyboardInset } from './keyboardInset'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Application root was not found.')
const pwaUpdate = getDefaultPwaUpdate()
// On an iPhone the keyboard covers the bottom of the page: this lifts the action bar above it.
watchKeyboardInset()
// A waiting update is applied here, before the first render (bounded, no loop, never on first install).
launchApp(() => {
  createRoot(rootElement).render(<StrictMode><App pwaUpdate={pwaUpdate} /></StrictMode>)
  pwaUpdate.start()
})
