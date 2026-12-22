// Serves a built site directory under /Greeklish-App/ (the app's base path). Used to dry-run a test deploy locally
// and for the phone layout preview through an HTTPS tunnel (see docs/phase-4-3-owner-guide.md).
// Usage: node scripts/serve-site.cjs <dir> [port]      (default port 4190, listens on 127.0.0.1)
// Unlike `vite preview`, it accepts any Host header, which a tunnel needs. Responses are sent with no-cache.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const BASE = '/Greeklish-App/'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv; charset=utf-8' }

/**
 * `getDir` may change between requests, so a caller can "deploy" by swapping the directory.
 * Through a tunnel anyone with the URL can reach this server, so no request may stop it: a bad request gets 400,
 * and a file it cannot read ends that response only. Only files inside the directory are ever served.
 */
function createSiteServer(getDir) {
  return http.createServer((req, res) => {
    // Only the path matters, so the client's Host header is not used: a malformed one would make the URL invalid.
    let url, rel
    try {
      url = new URL(req.url, 'http://localhost')
      if (url.pathname.startsWith(BASE)) rel = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html'
    } catch {
      res.writeHead(400).end(); return
    }
    if (url.pathname === '/') { res.writeHead(302, { Location: BASE }).end(); return }
    if (rel === undefined) { res.writeHead(404).end(); return }
    const dir = path.resolve(getDir())
    const file = path.join(dir, rel)
    let found = false
    try { found = file.startsWith(dir + path.sep) && fs.statSync(file).isFile() } catch { /* missing or unreadable: 404 */ }
    if (!found) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
}

module.exports = { createSiteServer, BASE }

if (require.main === module) {
  const dir = process.argv[2]
  const port = Number(process.argv[3] || 4190)
  if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) { console.error('Usage: node scripts/serve-site.cjs <built-site-dir> [port]  (the dir must contain index.html)'); process.exit(2) }
  createSiteServer(() => dir).listen(port, '127.0.0.1', () => console.log(`Serving ${path.resolve(dir)} at http://localhost:${port}${BASE}`))
}
