import { existsSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

interface Icon { src: string; sizes: string; type: string; purpose?: string }
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as { id: string; start_url: string; scope: string; display: string; icons: Icon[] }

describe('public/manifest.webmanifest', () => {
  const manifest = read('public/manifest.webmanifest')
  test('has id, start_url, scope for the Pages base path, and standalone display', () => {
    expect(manifest.id).toBe('/Greeklish-App/')
    expect(manifest.start_url).toBe('/Greeklish-App/')
    expect(manifest.scope).toBe('/Greeklish-App/')
    expect(manifest.display).toBe('standalone')
  })
  test('lists 192, 512 and maskable 512 PNG icons that exist in public/', () => {
    const find = (sizes: string, purpose: string) => manifest.icons.find(i => i.sizes === sizes && i.purpose === purpose && i.type === 'image/png')
    for (const icon of [find('192x192', 'any'), find('512x512', 'any'), find('512x512', 'maskable')]) {
      expect(icon).toBeTruthy()
      expect(existsSync(join('public', icon!.src))).toBe(true)
    }
    expect(existsSync('public/apple-touch-icon.png')).toBe(true)
  })
})

describe('built dist/manifest.webmanifest', () => {
  test('resolves every icon under the /Greeklish-App/ base path', () => {
    execSync('npx vite build', { stdio: 'pipe' })
    const manifest = read('dist/manifest.webmanifest')
    const base = new URL(manifest.start_url, 'https://example.test')
    expect(base.pathname).toBe('/Greeklish-App/')
    for (const icon of manifest.icons) {
      const url = new URL(icon.src, new URL('/Greeklish-App/manifest.webmanifest', 'https://example.test'))
      expect(url.pathname.startsWith(manifest.scope)).toBe(true)
      expect(existsSync(join('dist', url.pathname.slice('/Greeklish-App/'.length)))).toBe(true)
    }
    const html = readFileSync('dist/index.html', 'utf8')
    expect(html).toContain('rel="apple-touch-icon" href="./apple-touch-icon.png"')
  })
}, 60000)
