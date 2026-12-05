// Vitest alias for `virtual:pwa-register` (the plugin only provides it in vite builds). It never registers anything.
export function registerSW(): (reloadPage?: boolean) => Promise<void> {
  return async () => undefined
}
