import type { AppearancePreference } from '../localState'
import { InstallHelp, type BeforeInstallPromptEvent, type InstallEnvironment } from './InstallHelp'
import { summarizeContentStatus, type VocabularyLoadState } from '../vocabulary'

interface SettingsProps {
  appearance: AppearancePreference
  status: VocabularyLoadState
  update: (appearance: AppearancePreference) => void
  install?: { environment: InstallEnvironment; promptEvent?: BeforeInstallPromptEvent; onPromptUsed: () => void }
}

export function Settings({ appearance, status, update, install }: SettingsProps) {
  return (
    <section className="card" aria-labelledby="settings-title">
      <p className="eyebrow">Preferences</p>
      <h2 id="settings-title">Settings</h2>
      <fieldset className="option-group">
        <legend>Appearance</legend>
        {(['system', 'light', 'dark'] as const).map(a => (
          <label className="radio-option" key={a}>
            <input type="radio" name="appearance" checked={appearance === a} onChange={() => update(a)} />
            {a[0].toUpperCase() + a.slice(1)}
          </label>
        ))}
      </fieldset>
      <h3>Vocabulary status</h3>
      <p className="intro" role="status">{describe(status)}</p>
      {install && <InstallHelp {...install} />}
    </section>
  )
}

const formatWhen = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function describe(state: VocabularyLoadState): string {
  const summary = summarizeContentStatus(state)
  if (summary.source === 'current') return 'Vocabulary is current.'
  if (summary.source === 'cached') return `Using saved vocabulary because ${summary.reason}. Saved copy last updated ${formatWhen(summary.cachedAt ?? '')}.`
  return 'Vocabulary is not available.'
}
