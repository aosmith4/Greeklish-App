import type { AppearancePreference } from '../localState'
import type { VocabularyLoadState } from '../vocabulary'

interface SettingsProps {
  appearance: AppearancePreference
  status: VocabularyLoadState['status']
  update: (appearance: AppearancePreference) => void
}

export function Settings({ appearance, status, update }: SettingsProps) {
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
      <p className="intro" role="status">{status === 'network-data' ? 'Current vocabulary loaded.' : 'Saved vocabulary loaded (cached fallback).'}</p>
    </section>
  )
}
