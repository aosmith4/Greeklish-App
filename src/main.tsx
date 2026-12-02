import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './responsive.css'
import { App } from './App'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Application root was not found.')
createRoot(rootElement).render(<StrictMode><App /></StrictMode>)
