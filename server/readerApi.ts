import { createServer, get, type IncomingMessage, type ServerResponse } from 'node:http'
import { json } from 'node:stream/consumers'
import { digest } from './privacy.ts'
import { realtime } from './realtime.ts'

type Preview = {
  owner: string
  assets: (path: string, res: ServerResponse) => Promise<void>
  store?: Pick<ReturnType<typeof realtime>, 'write' | 'current' | 'expire'> & { read: () => unknown }
}

async function ranked(socketPath: string, id: string) {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get({ socketPath, path: '/api/media', signal: AbortSignal.timeout(6000) }, resolve).on('error', reject)
  })
  if (response.statusCode !== 200) {
    response.resume()
    throw Error('Directory unavailable')
  }
  const feed = await json(response) as {
    ranking: { sites: { tagId: string | null }[] }; media: { id: string }[]; validFor: number
  }
  if (!Number.isFinite(feed.validFor) || feed.validFor <= 0 ||
      !Array.isArray(feed.ranking?.sites) || !Array.isArray(feed.media))
    throw Error('No current ranking')
  return feed.ranking.sites.some(site => site.tagId === id) && feed.media.some(row => row.id === id)
}

export function createReaderServer(origin: string, config: Preview | { mediaSocket: string }) {
  const preview = 'owner' in config ? config : undefined
  if (new URL(origin).origin !== origin || !origin.startsWith('https://') || (preview && !preview.owner))
    throw Error('Invalid reader configuration')
  const data = preview?.store ?? realtime()
  const pending = new Map<string, symbol>()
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
        if ('mediaSocket' in config) {
          if (typeof input?.id !== 'string' || typeof input.receipt !== 'string') return fail(400)
          const key = digest(input.id + ':' + input.receipt)
          if (input.choices === null) pending.delete(key)
          else {
            if (input.consent !== true || !Array.isArray(input.choices)) return fail(400)
            // A newer edit or withdrawal supersedes an outstanding lookup on this receipt.
            const token = Symbol()
            pending.set(key, token)
            try {
              const allowed = await ranked(config.mediaSocket, input.id).catch(() => null)
              if (pending.get(key) !== token) return fail(409)
              if (!allowed) return fail(allowed === null ? 503 : 400)
            } finally {
              if (pending.get(key) === token) pending.delete(key)
            }
          }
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
