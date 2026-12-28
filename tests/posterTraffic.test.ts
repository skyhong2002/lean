import { expect, it } from 'vitest'
import { spectrum, percentText, type Traffic } from '../src/play/posterTraffic'
import { posterChannels } from '../server/playChannels'
import { ALL_MEDIA } from '../src/catalog'
import { rankedChannels } from '../src/insights/rankedChannels'

const timestamp = { period: '2026.11', fetchedAt: '2026-12-27T16:00:00Z' }
const traffic: Traffic = {
  sites: {
    ...timestamp,
    rows: {
      a: { domain: 'a.org', visits: 30 },
      b: { domain: 'b.org', visits: 10 },
      c: { domain: 'sub.a.org', visits: 5 },
    },
  },
  youtube: {
    ...timestamp,
    rows: {
      a: { views: 100, total: 1, used: 1 },
      b: { views: null, total: 1, used: 0 },
      c: { views: 400, total: 3, used: 2 },
    },
  },
}
const a = { id: 'a', name: 'A', point: 0 } as const
const b = { id: 'b', name: 'B', point: 2 } as const
const c = { id: 'c', name: 'C', point: 4 } as const
it('deduplicates overlapping domains in either order without losing video shares', () => {
  const data = spectrum([c, a, b, a], traffic)
  expect(data.web.shares.map((s) => s.percent)).toEqual([75, null, 25, null, null])
  expect(data.yt.shares.map((s) => s.percent)).toEqual([20, null, null, null, 80])
  expect(data.values[0].overlaps).toBe(true)
  expect(data.channels).toBe(3)
  expect(data.mapped).toBe(5)
})
it('gives both columns five independent bands in the order of the scale', () => {
  const rows = [0, 1, 2, 3, 4].map((point) => ({ id: String(point), name: String(point), point })) as Parameters<
    typeof spectrum
  >[0]
  const data = spectrum(rows, {
    sites: {
      ...timestamp,
      rows: Object.fromEntries(rows.map(({ id, point }) => [id, { domain: id + '.tw', visits: point + 1 }])),
    },
    youtube: {
      ...timestamp,
      rows: Object.fromEntries(rows.map(({ id, point }) => [id, { used: 1, total: 1, views: 5 - point }])),
    },
  })
  for (const { point } of rows) {
    expect(data.web.shares[point].percent).toBeCloseTo(((point + 1) * 100) / 15)
    expect(data.yt.shares[point].percent).toBeCloseTo(((5 - point) * 100) / 15)
  }
})
it('recomputes both denominators using only the selected brands', () => {
  const data = spectrum([b, c], traffic)
  expect(data.web.sum).toEqual(15)
  expect(data.web.shares[4].percent).toBeCloseTo(100 / 3)
  expect(data.yt.shares[4].percent).toBe(100)
  expect(spectrum([b], traffic).yt.shares[2].percent).toBeNull()
  expect(spectrum([b]).web.count).toBe(0)
})
it('distinguishes missing, zero and small nonzero percentages', () => {
  expect([null, 0, 0.001, 99.999, 100].map(percentText)).toEqual(['—', '0%', '<0.1%', '>99.9%', '100%'])
  const t = structuredClone(traffic)
  t.youtube!.rows.a.views = 0
  expect(spectrum([a], t).yt.shares[0].percent).toBeNull()
  expect(spectrum([a, c], t).yt.shares[0].percent).toBe(0)
})
it('labels a net loss and excludes it from the viewing shares only', () => {
  const t = structuredClone(traffic)
  t.youtube!.rows.a.views = -12
  const data = spectrum([a, c], t)
  expect(data.values[0]).toMatchObject({ declined: true, yt: null, web: 30 })
  expect(data.yt.shares[4].percent).toBe(100)
  expect(data.channels).toBe(2)
})
it('keeps video mappings unique across the complete play catalog', () => {
  const channels = posterChannels(ALL_MEDIA.map((m) => m.id))
  const all = Object.values(channels).flat()
  expect(new Set(all.map((c) => c.youtubeId)).size).toBe(all.length)
  expect(Object.keys(channels).every((id) => ALL_MEDIA.some((m) => m.id === id))).toBe(true)
  expect(Object.values(rankedChannels).flat().length).toBeLessThan(all.length)
})
