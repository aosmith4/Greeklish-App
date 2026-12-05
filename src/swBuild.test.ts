import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

// Builds to its own temp dir (not dist/) so it cannot race the manifest test that rebuilds dist/.
let out = ''
beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'greeklish-sw-'))
  execSync(`npx vite build --outDir "${out}" --emptyOutDir`, { stdio: 'pipe' })
}, 60000)
afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

const code = (file: string) => readFileSync(join(out, file), 'utf8')
  .replace(/\/\*[^]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/'/g, '"')
  .replace(/\s+/g, '')

describe('built service worker (prompt mode)', () => {
  test('never calls skipWaiting unconditionally; its only call is inside the SKIP_WAITING message handler', () => {
    const files = readdirSync(out).filter(name => name === 'sw.js' || /^workbox-.*\.js$/.test(name))
    const calls = files.flatMap(name => code(name).match(/skipWaiting\(/g) ?? [])
    expect(calls).toHaveLength(1)
    const handler = code('sw.js').match(/addEventListener\("message",([^]*?)self\.skipWaiting\(\)/)
    expect(handler).not.toBeNull()
    expect(handler![1]).toContain('"SKIP_WAITING"')
    expect(handler![1]).not.toContain('addEventListener')
  })
  test('has the SKIP_WAITING handler and clients.claim, and no injected registerSW script', () => {
    expect(code('sw.js')).toContain('"SKIP_WAITING"')
    expect(code('sw.js')).toMatch(/clientsClaim\(\)/)
    expect(readFileSync(join(out, 'index.html'), 'utf8')).not.toContain('registerSW')
  })
})
