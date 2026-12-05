import type { AppearancePreference } from '../localState'
import { InstallHelp, type BeforeInstallPromptEvent, type InstallEnvironment } from './InstallHelp'
import { buildInfo, formatBuildMarker, type BuildInfo } from '../buildInfo'
import type { PwaUpdateState } from '../pwaUpdate'
import { summarizeContentStatus, type VocabularyLoadState } from '../vocabulary'

interface SettingsProps {
  appearance: AppearancePreference
  status: VocabularyLoadState
  update: (appearance: AppearancePreference) => void
  /** Service-worker update status; omitted in tests that do not care. */
  updateState?: PwaUpdateState
  build?: BuildInfo
  install?: { environment: InstallEnvironment; promptEvent?: BeforeInstallPromptEvent; onPromptUsed: () => void }
}

export function Settings({ appearance, status, update, install, updateState, build = buildInfo }: SettingsProps) {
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
      <h3>App version</h3>
      <p className="intro build-marker">Version {formatBuildMarker(build)}</p>
      <p className="intro update-status" role="status">{updateState?.waiting ? 'Update ready. Use "Update now" in the banner, or it applies at the next launch.' : 'No update waiting.'}</p>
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
