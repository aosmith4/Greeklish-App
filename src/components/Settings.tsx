import type { AppearancePreference, HintPreference, PalettePreference } from '../localState'
import { Segmented } from './controls'
import { hintPreferences, palettes, UNSAVED_NOTE } from './types'
import { InstallHelp, type BeforeInstallPromptEvent, type InstallEnvironment } from './InstallHelp'
import { buildInfo, formatBuildMarker, type BuildInfo } from '../buildInfo'
import type { PwaUpdateState } from '../pwaUpdate'
import { summarizeContentStatus, type VocabularyLoadState } from '../vocabulary'

interface SettingsProps {
  appearance: AppearancePreference
  /** False when the database could not be opened, so answers are not saved. Omitted in tests that do not care. */
  saving?: boolean
  status: VocabularyLoadState
  update: (appearance: AppearancePreference) => void
  /** Omitted in tests that do not care about hints. */
  hints?: { preference: HintPreference; update: (preference: HintPreference) => void }
  palette?: { preference: PalettePreference; update: (preference: PalettePreference) => void }
  /** Service-worker update status; omitted in tests that do not care. */
  updateState?: PwaUpdateState
  build?: BuildInfo
  install?: { environment: InstallEnvironment; promptEvent?: BeforeInstallPromptEvent; onPromptUsed: () => void }
}

const appearances: readonly { value: AppearancePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export function Settings({ appearance, saving = true, status, update, hints, palette, install, updateState, build = buildInfo }: SettingsProps) {
  return (
    <section className="card" aria-labelledby="settings-title">
      <p className="eyebrow">Preferences</p>
      <h2 id="settings-title">Settings</h2>
      <Segmented legend="Appearance" name="appearance" value={appearance} options={appearances} change={update} />
      {palette && (
        <fieldset className="palette-picker">
          <legend className="field-caption">Colour</legend>
          <div className="palette-options">
            {palettes.map(option => (
              <label className="palette-option" data-palette={option.value} key={option.value}>
                <input type="radio" name="palette" checked={palette.preference === option.value} onChange={() => palette.update(option.value)} />
                <span className="swatch" aria-hidden="true" />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {hints && (
        <>
          <Segmented legend="Grammar hints" name="hints" value={hints.preference} options={hintPreferences} change={hints.update} />
          <p className="note">A hint such as "acc. pl." says which form is wanted. It is always shown when the prompt would otherwise have more than one answer.</p>
        </>
      )}
      <h3>Saved on this device</h3>
      <p className="intro saving-status" role="status">{saving ? 'Progress and your review are saved on this device.' : UNSAVED_NOTE}</p>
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
