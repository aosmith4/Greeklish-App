// Serves a built site directory under /Greeklish-App/ (the app's base path). Used to dry-run a test deploy locally
// and for the phone layout preview through an HTTPS tunnel (see docs/phase-4-3-owner-guide.md).
// Usage: node scripts/serve-site.cjs <dir> [port]      (default port 4190, listens on 127.0.0.1)
// Unlike `vite preview`, it accepts any Host header, which a tunnel needs. Responses are sent with no-cache.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const BASE = '/Greeklish-App/'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv; charset=utf-8' }

/** `getDir` may change between requests, so a caller can "deploy" by swapping the directory. */
function createSiteServer(getDir) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const dir = path.resolve(getDir())
    if (url.pathname === '/') { res.writeHead(302, { Location: BASE }).end(); return }
    if (!url.pathname.startsWith(BASE)) { res.writeHead(404).end(); return }
    const rel = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html'
    const file = path.join(dir, rel)
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    fs.createReadStream(file).pipe(res)
  })
}

module.exports = { createSiteServer, BASE }

if (require.main === module) {
  const dir = process.argv[2]
  const port = Number(process.argv[3] || 4190)
  if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) { console.error('Usage: node scripts/serve-site.cjs <built-site-dir> [port]  (the dir must contain index.html)'); process.exit(2) }
  createSiteServer(() => dir).listen(port, '127.0.0.1', () => console.log(`Serving ${path.resolve(dir)} at http://localhost:${port}${BASE}`))
}
