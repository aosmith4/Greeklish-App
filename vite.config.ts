import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/Greeklish-App/',
  plugins: [VitePWA({ manifest: false, registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{css,html,js,svg,png,webmanifest,csv}'] } })],
})
