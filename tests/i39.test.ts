import { expect, it } from 'vitest'
import type { LinkObservation } from '../src/insights/links'
import { dailyShareRanking } from '../src/insights/ranking'
import type { InteractionSnapshot, SnapshotPolicy } from '../src/insights/snapshots'

const date = '2026-12-01'
const start = Date.parse(date + 'T00:00:00+08:00')
const day = 86_400_000
const policy: SnapshotPolicy = {
  source: 'feed', approved: true, fields: ['shares'], intervalMs: 1000, retentionMs: day * 5,
  validFrom: start - day, validUntil: start + day * 3,
}
const options = { date, policy, now: start + day * 2, basis: 'cumulative' as const }
const links: LinkObservation[] = ['a', 'b', 'c', 'd'].map(id => ({
  approved: true, source: 'article', url: 'https://news.example/' + id, observedAt: new Date(start).toISOString(),
}))
function row(link: number, offset: number, shares: number | null): InteractionSnapshot {
  return {
    source: 'feed', linkId: links[link].url, observedAt: start + offset,
    shares, comments: null, likes: null, status: shares === null ? 'missing' : 'observed',
  }
}

it('uses one source, Taiwan day boundaries and actual sample times for each basis', () => {
  const rows = [
    row(0, day, 300), row(0, day - 1000, 101), row(0, 0, 100), row(0, -1000, 2),
    row(1, 1000, 0), row(1, 2000, 5), { ...row(1, 3000, 400), source: 'other' },
  ]
  const totals = dailyShareRanking(links, rows, options)
  expect(totals).toMatchObject({ limit: 100, eligible: 2, rows: [
    { rank: 1, url: links[0].url, shares: 101, observedAt: start + day - 1000, basis: 'cumulative', from: null },
    { rank: 2, url: links[1].url, shares: 5 },
  ] })
  const increase = dailyShareRanking(links, rows, { ...options, basis: 'increase' })
  expect(increase.rows).toMatchObject([
    { rank: 1, source: 'feed', shares: 5, basis: 'increase', from: start + 1000, observedAt: start + 2000 },
    { rank: 2, shares: 1, from: start },
  ])
  expect(increase.scope).toContain('不能代表全網')
})

it('joins tracking variants and a reviewed redirect to one canonical series without counting aliases twice', () => {
  const canonical = links[0].url
  const alias: LinkObservation = {
    ...links[0], url: 'https://go.example/short',
    match: { approved: true, canonical, evidence: 'redirect' },
  }
  const tracked = { ...links[0], url: canonical + '?utm_source=test' }
  const snapshots = [
    row(0, 0, 10), row(0, 1000, 13), { ...row(0, 0, 500), linkId: alias.url },
    { ...row(0, 0, 600), linkId: tracked.url },
  ]
  for (const basis of ['cumulative', 'increase'] as const) {
    const result = dailyShareRanking([tracked, alias], snapshots, { ...options, basis })
    expect(result.eligible).toBe(1)
    expect(result.rows).toMatchObject([{ url: canonical, shares: basis === 'increase' ? 3 : 13 }])
  }
})

it('includes all ties at the cutoff in stable order and skips occupied ranks', () => {
  const rows = [row(2, 0, 3), row(1, 0, 3), row(3, 0, 0), row(0, 0, 4)]
  const result = dailyShareRanking([...links].reverse().concat(links[1]), rows, { ...options, limit: 2 })
  expect(result.rows.map(r => [r.rank, r.url])).toEqual([[1, links[0].url], [2, links[1].url], [2, links[2].url]])
  expect(result.eligible).toBe(4)
  expect(dailyShareRanking(links, rows, options).rows.at(-1)).toMatchObject({ rank: 4, shares: 0 })
})

it('does not infer an increase across gaps, decreases, or a single reading', () => {
  const rows = [
    row(0, 0, 1), row(0, 1000, null), row(0, 2000, 4),
    row(1, 0, 2), row(1, 1000, 1), row(1, 2000, 3),
    row(2, 0, 2), row(3, 0, 1), row(3, 1000, null),
  ]
  expect(dailyShareRanking(links, rows, { ...options, basis: 'increase' }).rows).toEqual([])
  expect(dailyShareRanking(links, rows, options).rows.map(r => r.shares)).toEqual([4, 3, 2])
})

it('requires both approvals and valid selection criteria', () => {
  const rows = [row(0, 0, 1)]
  for (const blocked of [null, { ...policy, approved: false }, { ...policy, validUntil: options.now }]) {
    expect(dailyShareRanking(links, rows, { ...options, policy: blocked })).toMatchObject({
      rows: [], message: expect.stringContaining('沒有可用'),
    })
  }
  expect(dailyShareRanking([{ ...links[0], approved: false }], rows, options).rows).toEqual([])
  expect(() => dailyShareRanking(links, rows, { ...options, date: '2026-02-30' })).toThrow()
  expect(() => dailyShareRanking(links, rows, { ...options, limit: 0 })).toThrow()
})

it('does not rank a link dated November 31 even with a real December 1 snapshot', () => {
  const invalid = { ...links[0], observedAt: '2026-11-31T00:00:00+08:00' }
  expect(dailyShareRanking([invalid], [row(0, 0, 10)], options).rows).toEqual([])
})

it('keeps a normalized slash date out of the next day’s ranking', () => {
  const invalid = { ...links[0], observedAt: '2026/11/31 00:00:00Z' }
  expect(dailyShareRanking([invalid, links[1]], [row(0, 0, 12), row(1, 0, 5)], options).rows)
    .toMatchObject([{ url: links[1].url, rank: 1 }])
})
