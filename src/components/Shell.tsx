import type { ReactNode } from 'react'
import type { AppearancePreference } from '../localState'
import type { View } from './types'

interface ShellProps {
  children: ReactNode
  view: View
  navigate: (view: Exclude<View, 'review'>) => void
  appearance: AppearancePreference
  /** Rendered in normal flow directly under the header. */
  banner?: ReactNode
}

export function Shell({ children, view, navigate, appearance, banner }: ShellProps) {
  return (
    <div className="app-shell" data-theme={appearance}>
      <header className="site-header">
        <div>
          <p className="eyebrow">Offline-first companion</p>
          <h1>Greek Learning App</h1>
        </div>
        <nav aria-label="Primary">
          <button className={view === 'exercises' ? 'nav-button active' : 'nav-button'} onClick={() => navigate('exercises')} aria-current={view === 'exercises' ? 'page' : undefined}>Exercises</button>
          <button className={view === 'statistics' ? 'nav-button active' : 'nav-button'} onClick={() => navigate('statistics')} aria-current={view === 'statistics' ? 'page' : undefined}>Statistics</button>
          <button className={view === 'settings' ? 'nav-button active' : 'nav-button'} onClick={() => navigate('settings')} aria-current={view === 'settings' ? 'page' : undefined}>Settings</button>
        </nav>
      </header>
      {banner}
      <main>{children}</main>
    </div>
  )
}
