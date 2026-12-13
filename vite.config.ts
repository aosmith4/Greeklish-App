import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// 'prompt': a new worker waits until the app activates it (tap, or at next launch before the first render).
// Registration is done by virtual:pwa-register in src/pwaUpdate.ts, so no registerSW.js script is injected.
export default defineConfig({
  base: '/Greeklish-App/',
  // Version marker shown in Settings: package version + build time + optional VITE_BUILD_LABEL.
  define: { __APP_BUILD__: JSON.stringify({ version, builtAt: new Date().toISOString(), label: process.env.VITE_BUILD_LABEL ?? '' }) },
  plugins: [VitePWA({
    manifest: false,
    registerType: 'prompt',
    injectRegister: false,
    workbox: { clientsClaim: true, globPatterns: ['**/*.{css,html,js,svg,png,webmanifest,csv,woff2}'] },
  })],
})
