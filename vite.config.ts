import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// The built site loads only its own files. GitHub Pages cannot send headers, so the policy is a <meta> tag, placed
// straight after the charset so it covers every script, stylesheet and fetch. Build only: the dev server's hot reload
// needs inline styles and a websocket, which this policy blocks.
const CONTENT_SECURITY_POLICY = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"

function contentSecurityPolicy(): Plugin {
  const charset = '<meta charset="UTF-8" />'
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      if (!html.includes(charset)) throw new Error(`index.html has no ${charset} to put the Content-Security-Policy after`)
      return html.replace(charset, `${charset}<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`)
    },
  }
}

// 'prompt': a new worker waits until the app activates it (tap, or at next launch before the first render).
// Registration is done by virtual:pwa-register in src/pwaUpdate.ts, so no registerSW.js script is injected.
export default defineConfig({
  base: '/Greeklish-App/',
  // Version marker shown in Settings: package version + build time + optional VITE_BUILD_LABEL.
  define: { __APP_BUILD__: JSON.stringify({ version, builtAt: new Date().toISOString(), label: process.env.VITE_BUILD_LABEL ?? '' }) },
  plugins: [contentSecurityPolicy(), VitePWA({
    manifest: false,
    registerType: 'prompt',
    injectRegister: false,
    workbox: { clientsClaim: true, globPatterns: ['**/*.{css,html,js,svg,png,webmanifest,csv,woff2}'] },
  })],
})
