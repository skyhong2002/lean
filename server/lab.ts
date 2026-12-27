// Private preview only. Run behind Tailscale Serve on loopback.
import { createServer, type ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { realtime } from './realtime.ts'
import { ALL_MEDIA } from '../src/catalog.ts'

const owner = process.env.OWNER
const origin = process.env.LAB_ORIGIN
if (!owner || !origin || new URL(origin).origin !== origin || !origin.startsWith('https://'))
  throw Error('Missing owner or origin')
const data = realtime()
const clients = new Set<ServerResponse>()
function publish() {
  const frame = 'data: ' + JSON.stringify(data.read()) + '\n\n'
  for (const res of clients) res.write(frame)
}
setInterval(() => {
  if (data.expire()) publish()
  for (const res of clients) res.write(': keepalive\n\n')
}, 10000).unref()
createServer(async (req, res) => {
  function fail(code: number) {
    res.writeHead(code).end()
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  )
  if (req.headers['tailscale-user-login'] !== owner) return fail(403)
  const path = req.url ?? ''
  try {
    if (req.method === 'POST' && path === '/api/readers') {
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return fail(403)
      let body = ''
      for await (const part of req) {
        body += part
        if (body.length > 2048) return fail(413)
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        return fail(400)
      }
      if (!data.write(input)) return fail(400)
      publish()
      res.writeHead(204).end()
      return
    }
    if (req.method !== 'GET') return fail(405)
    if (path === '/api/readers/current') {
      if (req.headers['x-lean-receipt'] === undefined) return fail(400)
      const current = data.current(req.headers['x-lean-receipt'], req.headers['x-lean-outlet'])
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ current }))
      return
    }
    if (path === '/api/readers') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
      clients.add(res)
      res.on('close', () => clients.delete(res))
      res.write('data: ' + JSON.stringify(data.read()) + '\n\n')
      return
    }
    if (path === '/') {
      const html = readFileSync('private/lab/index.html')
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html)
      return
    }
    const icon = /^\/media\/([a-z0-9_-]+)\.png\?v=[a-f0-9]{12}$/.exec(path)
    if (path !== '/api/media' && !(icon && ALL_MEDIA.some((m) => m.id === icon[1]))) return fail(404)
    const type = icon ? 'image/png' : 'application/json'
    const source = await fetch('https://lean.comeout.tw' + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(5500),
    })
    if (!source.ok || source.headers.get('content-type')?.split(';')[0] !== type) return fail(502)
    const bytes = await source.arrayBuffer()
    if (bytes.byteLength > 512 * 1024) return fail(502)
    if (icon) res.setHeader('Cache-Control', 'private, max-age=900')
    res.writeHead(200, { 'Content-Type': type }).end(Buffer.from(bytes))
  } catch {
    if (!res.headersSent) fail(502)
    else res.end()
  }
}).listen(Number(process.env.LAB_PORT ?? 19476), '127.0.0.1')
