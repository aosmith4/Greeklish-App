import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

function App() {
  return <div className="app-shell"><header className="site-header"><p className="eyebrow">Offline-first companion</p><h1>Greek Learning App</h1></header><main><section aria-labelledby="welcome-title" className="welcome-card"><h2 id="welcome-title">Your Greek practice space is getting ready.</h2><p>This foundation is ready for vocabulary review, with the learning tools to come in the next phase.</p></section></main></div>
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Application root was not found.')
createRoot(rootElement).render(<StrictMode><App /></StrictMode>)
