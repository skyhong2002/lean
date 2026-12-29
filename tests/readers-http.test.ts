import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createReaderServer } from '../server/readerApi.ts'
import { realtime } from '../server/realtime.ts'

const origin = 'https://lean.example'
const vote = { id: 'pts', receipt: 'a'.repeat(64), choices: ['green'], consent: true }

async function serve(server: ReturnType<typeof createReaderServer>) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Expected a TCP test listener')
  return 'http://127.0.0.1:' + address.port + '/api/readers'
}

async function directory(handler: RequestListener) {
  const dir = mkdtempSync(join(tmpdir(), 'lean-readers-'))
  const mediaSocket = join(dir, 'api.sock')
  const api = createServer(handler).listen(mediaSocket)
  await once(api, 'listening')
  return { mediaSocket, close() {
    api.close()
    api.closeAllConnections()
    rmSync(dir, { recursive: true, force: true })
  }}
}

const active = JSON.stringify({ ranking: { sites: [{ tagId: vote.id }] }, media: [{ id: vote.id }], validFor: 60000 })

it('serves the archived reader API without accepting new or edited anonymous votes', async () => {
  const server = createReaderServer(origin, { mediaSocket: 'unused' })
  const url = await serve(server)
  const send = (value: unknown) => fetch(url, {
    method:'POST', headers:{origin,'Content-Type':'application/json'}, body:JSON.stringify(value),
  })
  try {
    expect((await send(vote)).status).toBe(403)
    expect((await send({...vote,choices:['green','blue']})).status).toBe(403)
    expect((await send({...vote,choices:null,consent:false})).status).toBe(204)
    const status = await fetch(url+'/current',{
      headers:{'X-Lean-Receipt':vote.receipt,'X-Lean-Outlet':vote.id},
    })
    expect(await status.json()).toEqual({current:false})
  } finally {
    server.close()
    server.closeAllConnections()
  }
})

it('serves only live aggregates and a receipt check, without Tailscale or account credentials', async () => {
  const api = await directory((_, res) => res.end(active))
  const server = createReaderServer(origin, { ...api, research: true })
  const url = await serve(server)
  const send = (value: unknown, source = origin) => fetch(url, {
    method: 'POST', headers: { origin: source, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })
  const current = async () => (await fetch(url + '/current', {
    headers: { 'X-Lean-Receipt': vote.receipt, 'X-Lean-Outlet': vote.id },
  })).json()
  try {
    expect((await fetch(new URL('/', url))).status).toBe(404)
    expect((await fetch(new URL('/api/me', url))).status).toBe(404)
    expect((await fetch(url + '/current')).status).toBe(400)
    expect((await send(vote, 'https://other.example')).status).toBe(403)
    expect((await send({ ...vote, consent: false })).status).toBe(400)
    expect((await send('測'.repeat(700))).status).toBe(413)
    expect(await current()).toEqual({ current: false })
    const stream = await fetch(url)
    expect(stream.headers.get('Content-Type')).toBe('text/event-stream')
    expect(stream.headers.get('Cache-Control')).toContain('no-store')
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader()
    expect((await reader.read()).value).toBe('data: []\n\n')
    expect((await send(vote)).status).toBe(204)
    expect(await current()).toEqual({ current: true })
    const frame = (await reader.read()).value!
    expect(frame).not.toContain(vote.receipt)
    expect(JSON.parse(frame.slice(6))).toMatchObject([{ id: 'pts', total: 1, counts: { green: 1 } }])
    expect((await send({ ...vote, choices: null, consent: false })).status).toBe(204)
    expect((await reader.read()).value).toBe('data: []\n\n')
    expect(await current()).toEqual({ current: false })
    await reader.cancel()
  } finally {
    server.close()
    server.closeAllConnections()
    api.close()
  }
})

it('checks only new and revised answers against the current rank, never delaying a withdrawal', async () => {
  let response = active
  let hold!: (finish: () => void) => void
  const blocked = new Promise<() => void>(resolve => { hold = resolve })
  const calls: unknown[] = []
  const api = await directory((req, res) => {
    calls.push([req.method, req.url, req.headers.cookie, req.headers.authorization, req.headers['x-lean-receipt']])
    if (!response) hold(() => res.end(active))
    else res.end(response)
  })
  const server = createReaderServer(origin, { ...api, research: true })
  const url = await serve(server)
  const send = async (value: unknown) => (await fetch(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', Cookie: 'private',
      Authorization: 'private', 'X-Lean-Receipt': vote.receipt }, body: JSON.stringify(value),
  })).status
  const withdraw = { ...vote, choices: null, consent: false }
  try {
    expect(await send({ ...vote, id: 'udn' })).toBe(400)
    expect(await send(vote)).toBe(204)
    response = JSON.stringify({ ...JSON.parse(active), ranking: { sites: [{ tagId: 'udn' }] } })
    expect(await send({ ...vote, choices: ['blue'] })).toBe(400)
    response = JSON.stringify({ ...JSON.parse(active), validFor: 0 })
    expect(await send(vote)).toBe(503)
    response = JSON.stringify({ media: [{ id: vote.id }], validFor: 60000 })
    expect(await send({ ...vote, choices: ['blue'] })).toBe(503)
    response = ''
    const update = send({ ...vote, choices: ['white'] })
    const resume = await blocked
    expect(await send(withdraw)).toBe(204)
    resume()
    expect(await update).toBe(409)
    expect(calls).toEqual(Array(6).fill(['GET', '/api/media', undefined, undefined, undefined]))
    api.close()
    expect(await send(vote)).toBe(503)
    expect(await send(withdraw)).toBe(204)
  } finally {
    server.close()
    server.closeAllConnections()
    api.close()
  }
})

it('still checks the preview owner before any live request or asset', async () => {
  const server = createReaderServer(origin, { owner: 'test', assets: async (_, res) => { res.end('preview') } })
  const url = await serve(server)
  try {
    for (const path of [url, url + '/current', new URL('/', url)]) expect((await fetch(path)).status).toBe(403)
    expect((await fetch(new URL('/', url), { headers: { 'Tailscale-User-Login': 'test' } })).status).toBe(200)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})

it('bounds active answers but keeps edits, withdrawals and expiry working at capacity', () => {
  const db = realtime(1)
  const other = { ...vote, receipt: 'b'.repeat(64) }
  expect(db.write(vote, 0)).toBe(true)
  expect(db.write(other, 0)).toBe('full')
  expect(db.write({ ...vote, choices: ['white'] }, 0)).toBe(true)
  expect(db.write({ ...vote, choices: null }, 0)).toBe(true)
  expect(db.write(other, 0)).toBe(true)
  expect(db.expire(28 * 86400000)).toBe(true)
  expect(db.write(vote)).toBe(true)
})
