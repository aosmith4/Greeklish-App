// Renders public/icon.svg and public/icon-maskable.svg to PNG with the preinstalled Chromium (Playwright).
// Rerun: node scripts/generate-icons.cjs   (needs `playwright` resolvable; no project dependency is added)
const { chromium } = require('playwright')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const pub = join(__dirname, '..', 'public')
const jobs = [
  ['icon.svg', 'icon-192.png', 192],
  ['icon.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  // iOS applies its own rounding, so use the full-bleed maskable artwork for a square, opaque icon.
  ['icon-maskable.svg', 'apple-touch-icon.png', 180],
]

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  for (const [svg, out, size] of jobs) {
    const markup = readFileSync(join(pub, svg), 'utf8')
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`)
    await page.screenshot({ path: join(pub, out), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
    console.log('wrote', out)
  }
  await browser.close()
})()
