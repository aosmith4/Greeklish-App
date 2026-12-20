import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import './styles.css'
import { App } from './App'
import { launchApp } from './launch'
import { openDatabase } from './database'
import { getDefaultPwaUpdate } from './pwaUpdate'
import { watchKeyboardInset } from './keyboardInset'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Application root was not found.')
const pwaUpdate = getDefaultPwaUpdate()
// On an iPhone the keyboard covers the bottom of the page: this lifts the action bar above it.
watchKeyboardInset()
// A waiting update is applied here, before the first render (bounded, no loop, never on first install).
launchApp(() => {
  // Opening starts before the first render; the app reads progress and the saved review once it is open.
  const database = openDatabase()
  createRoot(rootElement).render(<StrictMode><App pwaUpdate={pwaUpdate} database={database} /></StrictMode>)
  pwaUpdate.start()
})
