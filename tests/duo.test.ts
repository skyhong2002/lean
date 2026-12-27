import { it, expect } from 'vitest'
import { once } from 'node:events'
import { invite, readInvite, compare } from '../src/duo/duo.ts'
import { scaleText } from '../src/duo/scalePoster.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
import { observationPeriod } from '../src/model.ts'
import { duoStore } from '../server/duoStore.ts'
import { createReaderServer } from '../server/readerApi.ts'

const today = new Date('2026-12-27T16:00:01Z')
const previous = new Date(+today - 2000)
const prior = observationPeriod(previous)
const period = observationPeriod(today)

it('carries a canonical roster of up to 61 media, never a tap order or answer', () => {
  expect(invite(['pts', 'cna'])).toBe('#pair/cna,pts')
  const all = ALL_MEDIA.map((m) => m.id)
  expect(readInvite(invite([...all].reverse()))).toEqual(all)
  expect(all.length).toBe(61)
  for (const bad of [
    '#pair/',
    '#pair/pts,pts',
    '#pair/pts,cna',
    '#pair/pts,0',
    '#pair/pts?me=3',
    '#pair/__proto__',
  ])
    expect(readInvite(bad)).toEqual([])
})

it('compares only mutually answered rows, preserving each period over midnight', () => {
  const card = scaleText(
    [
      { id: 'pts', name: '公視新聞', point: 0 },
      { id: 'cna', name: '中央社', point: 3 },
    ],
    prior,
  )
  expect(compare(card, ALL_MEDIA, { pts: 4, cna: 'skip', udn: 1 }, today)).toEqual({
    period: prior,
    matches: [{ id: 'pts', name: '公視新聞', point: 0, mine: 4, distance: 4 }],
  })
  expect(compare(card, ALL_MEDIA, { cna: 0, pts: 4 }, today)?.matches.map((m) => m.id)).toEqual([
    'pts',
    'cna',
  ])
  expect(compare(card, ALL_MEDIA, {}, today)?.matches).toEqual([])
  for (const bad of [
    card + '!',
    card.replace(prior, period),
    card.replace(prior, '2026/11/30 – 2026/11/31'),
    card.replace('中央社', '公視新聞'),
  ])
    expect(compare(bad, ALL_MEDIA, {}, previous)).toBeNull()
})

it('accepts either complete midpoint label, without guessing or rewriting other lines', () => {
  const card = scaleText([{ id: 'cna', name: '中央社', point: 2 }], period)
  const expected = compare(card, ALL_MEDIA, { cna: 2 }, today)
  expect(expected?.matches[0].distance).toBe(0)
  const other = card.replace('　兩邊相近', '　多元・兩邊相近')
  expect(other).not.toBe(card)
  expect(compare(other, ALL_MEDIA, { cna: 2 }, today)).toEqual(expected)
  expect(compare(other.replace('多元・', '其他・'), ALL_MEDIA, { cna: 2 }, today)).toBeNull()
  expect(compare(other.replace('個人觀察', '多元・兩邊相近'), ALL_MEDIA, {}, today)).toBeNull()
  expect(compare(other.replace('中央社', '中央社　兩邊相近'), ALL_MEDIA, {}, today)).toBeNull()
})

const sample = { id: 'pts', point: 0, period: prior, consent: true, receipt: 'a'.repeat(64) }
it('isolates scale, period and receipt and refuses a stale submit without blocking withdrawal', () => {
  const store = duoStore(2)
  for (const invalid of [
    { consent: false },
    { point: 5 },
    { point: 1.5 },
    { point: '0' },
    { id: 'other' },
    { receipt: '' },
    { period },
  ])
    expect(store.write({ ...sample, ...invalid }, +previous)).toBe(false)
  expect(store.write(sample, +previous)).toBe(true)
  expect(store.write(sample, +previous)).toBe(true)
  expect(store.read(+previous)).toEqual([{ id: 'pts', period: prior, counts: [1, 0, 0, 0, 0] }])
  expect(store.write(sample, +today)).toBe(false)
  expect(store.write({ ...sample, receipt: 'b'.repeat(64), period, point: 4 }, +today)).toBe(true)
  expect(store.read(+today)).toHaveLength(2)
  expect(store.write({ ...sample, period, point: 2 }, +today)).toBe(true)
  expect(store.write({ ...sample, period, receipt: 'c'.repeat(64) }, +today)).toBe('full')
  expect(store.read(+today)).toEqual([{ id: 'pts', period, counts: [0, 0, 1, 0, 1] }])
  for (let n = 0; n < 2; n++)
    expect(store.write({ ...sample, point: null, consent: false }, +today)).toBe(true)
  expect(store.read(+today)[0].counts).toEqual([0, 0, 0, 0, 1])
  expect(store.expire(+today + 28 * 86400000)).toBe(true)
  expect(store.read(+today + 28 * 86400000)).toEqual([])
})

it('requires the owner and same origin and streams the first voluntary response, edit and withdrawal', async () => {
  const origin = 'https://preview.example'
  const owner = 'test-owner'
  const server = createReaderServer(origin, {
    owner,
    store: duoStore(),
    async assets(_, res) {
      res.end('preview')
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error()
  const url = 'http://127.0.0.1:' + addr.port + '/api/readers'
  const headers = { 'tailscale-user-login': owner, origin, 'Content-Type': 'application/json' }
  const send = (point: number | null, extra = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify({ ...sample, period: observationPeriod(), point, consent: point !== null }),
    })
  try {
    expect((await fetch(url)).status).toBe(403)
    expect((await send(0, { 'tailscale-user-login': 'other' })).status).toBe(403)
    expect((await send(0, { origin: 'https://other.example' })).status).toBe(403)
    const response = await fetch(url, { headers })
    const stream = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    expect((await stream.read()).value).toBe('data: []\n\n')
    for (const [point, counts] of [
      [0, [1, 0, 0, 0, 0]],
      [3, [0, 0, 0, 1, 0]],
      [null, []],
    ] as const) {
      expect((await send(point)).status).toBe(204)
      const frame = JSON.parse((await stream.read()).value!.slice(6))
      expect(frame).toEqual(point === null ? [] : [{ id: 'pts', period: observationPeriod(), counts }])
      const state = await fetch(url + '/current', {
        headers: { ...headers, 'x-lean-receipt': sample.receipt, 'x-lean-outlet': sample.id },
      })
      expect(await state.json()).toEqual({ current: point !== null })
    }
    await stream.cancel()
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
