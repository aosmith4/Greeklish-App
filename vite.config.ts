import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// 'prompt': a new worker waits until the app activates it (tap, or at next launch before the first render).
// Registration is done by virtual:pwa-register in src/pwaUpdate.ts, so no registerSW.js script is injected.
export default defineConfig({
  base: '/Greeklish-App/',
  plugins: [VitePWA({
    manifest: false,
    registerType: 'prompt',
    injectRegister: false,
    workbox: { clientsClaim: true, globPatterns: ['**/*.{css,html,js,svg,png,webmanifest,csv}'] },
  })],
})
