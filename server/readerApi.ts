import { createServer, type ServerResponse } from 'node:http'
import { realtime } from './realtime.ts'

type Preview = { owner: string; assets: (path: string, res: ServerResponse) => Promise<void> }

export function createReaderServer(origin: string, preview?: Preview) {
  if (new URL(origin).origin !== origin || !origin.startsWith('https://') || (preview && !preview.owner))
    throw Error('Invalid reader configuration')
  const data = realtime()
  const clients = new Set<ServerResponse>()
  const frame = () => 'data: ' + JSON.stringify(data.read()) + '\n\n'
  function broadcast(message: string) {
    for (const res of clients) {
      // Drop lagging streams instead of queuing an unbounded history of replies.
      if (res.writableNeedDrain) res.destroy()
      else res.write(message)
    }
  }
  const timer = setInterval(() => {
    broadcast(data.expire() ? frame() : ': keepalive\n\n')
  }, 10000).unref()
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    function fail(code: number) {
      res.writeHead(code).end()
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (preview && req.headers['tailscale-user-login'] !== preview.owner) return fail(403)
    if (req.headers.origin !== undefined && req.headers.origin !== origin) return fail(403)
    const path = req.url ?? ''
    try {
      if (req.method === 'POST' && path === '/api/readers') {
        if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
          return fail(403)
        const parts: Buffer[] = []
        let size = 0
        for await (const part of req) {
          size += part.length
          if (size > 2048) return fail(413)
          parts.push(part)
        }
        let input
        try {
          input = JSON.parse(Buffer.concat(parts).toString())
        } catch {
          return fail(400)
        }
        const result = data.write(input)
        if (!result) return fail(400)
        if (result === 'full') return fail(503)
        if (clients.size) broadcast(frame())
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
        if (clients.size >= 160) return fail(503)
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
        clients.add(res)
        res.on('close', () => clients.delete(res))
        res.write(frame())
        return
      }
      if (preview) return await preview.assets(path, res)
      fail(404)
    } catch {
      if (!res.headersSent) fail(502)
      else res.end()
    }
  })
  server.on('close', () => clearInterval(timer))
  return server
}
