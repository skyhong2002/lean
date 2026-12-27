import { once } from 'node:events'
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

it('serves only live aggregates and a receipt check, without Tailscale or account credentials', async () => {
  const server = createReaderServer(origin)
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
