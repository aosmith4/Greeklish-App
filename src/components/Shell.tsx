import type { ReactNode } from 'react'
import type { AppearancePreference, PalettePreference } from '../localState'
import type { View } from './types'

interface ShellProps {
  children: ReactNode
  view: View
  navigate: (view: Exclude<View, 'review'>) => void
  appearance: AppearancePreference
  palette?: PalettePreference
  /** Rendered in normal flow directly under the header. */
  banner?: ReactNode
}

const TABS: readonly { view: Exclude<View, 'review'>; label: string }[] = [
  { view: 'study', label: 'Study' },
  { view: 'statistics', label: 'Statistics' },
  { view: 'settings', label: 'Settings' },
]

export function Shell({ children, view, navigate, appearance, palette = 'blue', banner }: ShellProps) {
  return (
    <div className="app-shell" data-theme={appearance} data-palette={palette}>
      <header className="site-header">
        <nav aria-label="Primary">
          {TABS.map(tab => (
            <button key={tab.view} className="nav-button" onClick={() => navigate(tab.view)} aria-current={view === tab.view ? 'page' : undefined}>{tab.label}</button>
          ))}
        </nav>
      </header>
      {banner}
      <main>{children}</main>
    </div>
  )
}
