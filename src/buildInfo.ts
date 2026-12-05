export interface BuildInfo {
  readonly version: string
  /** ISO timestamp taken when the bundle was built. */
  readonly builtAt: string
  /** Optional label from VITE_BUILD_LABEL (empty when unset). */
  readonly label: string
}

/** Replaced at build time by Vite `define`; under Vitest (no define) a fixed safe default is used. */
export const buildInfo: BuildInfo = typeof __APP_BUILD__ === 'undefined' ? { version: '0.0.0-test', builtAt: '1970-01-01T00:00:00.000Z', label: '' } : __APP_BUILD__

export function formatBuildMarker(info: BuildInfo = buildInfo): string {
  return `${info.version}${info.label ? ` (${info.label})` : ''}, built ${info.builtAt}`
}
