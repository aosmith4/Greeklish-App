import type { ReactNode } from 'react'
import type { AppearancePreference, PalettePreference } from '../localState'
import type { TabView, View } from './types'

interface ShellProps {
  children: ReactNode
  view: View
  navigate: (view: TabView) => void
  appearance: AppearancePreference
  palette?: PalettePreference
  /** Rendered in normal flow directly under the header. */
  banner?: ReactNode
  /** Shown in place of the tabs, during a review. */
  header?: ReactNode
}

const TABS: readonly { view: TabView; label: string }[] = [
  { view: 'study', label: 'Study' },
  { view: 'statistics', label: 'Statistics' },
  { view: 'settings', label: 'Settings' },
]

export function Shell({ children, view, navigate, appearance, palette = 'blue', banner, header }: ShellProps) {
  return (
    <div className="app-shell" data-theme={appearance} data-palette={palette}>
      <header className="site-header">
        {header ?? (
          <nav aria-label="Primary">
            {TABS.map(tab => (
              <button key={tab.view} className="nav-button" onClick={() => navigate(tab.view)} aria-current={view === tab.view ? 'page' : undefined}>{tab.label}</button>
            ))}
          </nav>
        )}
      </header>
      {banner}
      <main>{children}</main>
    </div>
  )
}
