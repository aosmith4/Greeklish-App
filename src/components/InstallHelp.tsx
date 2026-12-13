import { useEffect, useState } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface InstallEnvironment {
  readonly standalone: boolean
  readonly ios: boolean
}

export function detectInstallEnvironment(): InstallEnvironment {
  if (typeof window === 'undefined') return { standalone: false, ios: false }
  const nav = window.navigator as Navigator & { standalone?: boolean }
  const standalone = nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
  const ua = nav.userAgent
  // iPadOS 13+ reports a Mac user agent but has touch points.
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
  return { standalone, ios }
}

/** Captures `beforeinstallprompt` from app start so Settings can use it whenever it is opened. */
export function useInstallPrompt(): { event: BeforeInstallPromptEvent | undefined; clear: () => void } {
  const [event, setEvent] = useState<BeforeInstallPromptEvent>()
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as BeforeInstallPromptEvent) }
    const onInstalled = () => setEvent(undefined)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])
  return { event, clear: () => setEvent(undefined) }
}

interface InstallHelpProps {
  readonly environment: InstallEnvironment
  readonly promptEvent?: BeforeInstallPromptEvent
  readonly onPromptUsed?: () => void
}

/** Small, dismissible help item for Settings. Dismissal is session-only so no stored format changes. */
export function InstallHelp({ environment, promptEvent, onPromptUsed }: InstallHelpProps) {
  const [dismissed, setDismissed] = useState(false)
  if (environment.standalone || dismissed) return null
  const showAndroid = Boolean(promptEvent)
  if (!showAndroid && !environment.ios) return null

  const install = async () => {
    if (!promptEvent) return
    try { await promptEvent.prompt(); await promptEvent.userChoice } catch { /* the browser declined to show it */ }
    onPromptUsed?.()
  }

  return (
    <aside className="content-status install-help" aria-labelledby="install-help-title">
      <h3 id="install-help-title">Install this app</h3>
      {showAndroid
        ? <p>Add it to your home screen to open it like an app, even offline.</p>
        : <p>To install on iPhone or iPad in Safari: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>}
      <div className="install-actions">
        {showAndroid && <button type="button" className="small-action" onClick={() => void install()}>Install app</button>}
        <button type="button" className="small-action" onClick={() => setDismissed(true)}>Dismiss</button>
      </div>
    </aside>
  )
}
