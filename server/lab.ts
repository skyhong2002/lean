// Private preview only. Run behind Tailscale Serve on loopback.
import { readFileSync } from 'node:fs'
import { createReaderServer } from './readerApi.ts'
import { ALL_MEDIA } from '../src/catalog.ts'

const owner = process.env.OWNER
const origin = process.env.LAB_ORIGIN
if (!owner || !origin) throw Error('Missing owner or origin')
createReaderServer(origin, {
  owner,
  async assets(path, res) {
    function fail(code: number) {
      res.writeHead(code).end()
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    if (path === '/') {
      const html = readFileSync('private/lab/index.html')
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html)
      return
    }
    const icon = /^\/media\/([a-z0-9_-]+)\.png\?v=[a-f0-9]{12}$/.exec(path)
    if (path !== '/api/media' && !(icon && ALL_MEDIA.some((m) => m.id === icon[1]))) return fail(404)
    const type = icon ? 'image/png' : 'application/json'
    const source = await fetch('https://lean.comeout.tw' + (icon ? path : '/api/media/catalog'), {
      redirect: 'error',
      signal: AbortSignal.timeout(5500),
    })
    if (!source.ok || source.headers.get('content-type')?.split(';')[0] !== type) return fail(502)
    const bytes = await source.arrayBuffer()
    if (bytes.byteLength > 512 * 1024) return fail(502)
    if (icon) res.setHeader('Cache-Control', 'private, max-age=900')
    res.writeHead(200, { 'Content-Type': type }).end(Buffer.from(bytes))
  },
}).listen(Number(process.env.LAB_PORT ?? 19476), '127.0.0.1')
