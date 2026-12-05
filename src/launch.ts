import { applyWaitingUpdateAtLaunch, type LaunchResult } from './pwaUpdate'

/**
 * Gate the first render on the launch-time update apply. `render` runs unless the apply triggered a reload, and
 * runs at once when the answer needs no service-worker lookup (unsupported, first install, guarded). Any failure renders.
 */
export function launchApp(render: () => void, applyAtLaunch: () => LaunchResult | Promise<LaunchResult> = applyWaitingUpdateAtLaunch): void {
  let outcome: LaunchResult | Promise<LaunchResult>
  try { outcome = applyAtLaunch() } catch { outcome = 'error' }
  if (typeof outcome === 'string') {
    if (outcome !== 'reloading') render()
    return
  }
  outcome.then(result => { if (result !== 'reloading') render() }, () => render())
}
