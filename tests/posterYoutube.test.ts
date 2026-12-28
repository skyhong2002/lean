import { expect, it } from 'vitest'
import { monthBounds, observedDelta, youtubeSnapshot } from '../server/posterYoutube'
import { rankedChannels, youtubeOnly } from '../src/insights/rankedChannels'

const channels = rankedChannels['udn.com']
const channel = channels[0]
const month = '202402'
const range = monthBounds(month)
function trend(a: number | null, b: number | null) {
  return {
    data: {
      rows: [
        { date: range.from, views: a, dailyViews: 10, estimate: 100 },
        { date: range.to, views: b, dailyViews: 20, estimate: 200 },
      ],
    },
    meta: { timezone: 'Asia/Taipei', coverage: { channelId: Number(channel.id), channelTitle: channel.title } },
  }
}

it('uses the previous and current calendar month ends, once the Taipei month closes', () => {
  expect(range).toEqual({ from: '2024-01-31', to: '2024-02-29', period: '2024.02' })
  const start = Date.parse('2024-01-31T16:00:00Z')
  expect(monthBounds('202401', start)).toEqual({ from: '2023-12-31', to: '2024-01-31', period: '2024.01' })
  expect(() => monthBounds('202401', start - 1)).toThrow()
  expect(() => monthBounds('202413')).toThrow()
})

it('counts only measured monthly net gains with exact, unique boundaries and channel match', () => {
  expect(observedDelta(channel, trend(200, 500), range)).toBe(300)
  expect(observedDelta(channel, trend(200, 200), range)).toBe(0)
  expect(observedDelta(channel, trend(100, 80), range)).toBe(-20)
  const dup = trend(200, 500)
  dup.data.rows.push(dup.data.rows[0])
  const shifted = trend(200, 500)
  shifted.data.rows[0].date = '2024-02-01'
  const badZone = trend(200, 500)
  badZone.meta.timezone = 'UTC'
  for (const raw of [
    null,
    {},
    dup,
    shifted,
    badZone,
    trend(null, 500),
    trend(1, null),
    trend(-1, 2),
    trend(1.2, 2),
  ]) {
    expect(observedDelta(channel, raw, range)).toBeNull()
  }
  expect(observedDelta(channels[1], trend(1, 2), range)).toBeNull()
  expect(observedDelta({ ...channel, title: '別的頻道' }, trend(1, 2), range)).toBeNull()
})

it('offsets growth with a decline on another channel of the same outlet', async () => {
  const snapshot = await youtubeSnapshot(month, { udn: channels }, async (c) => {
    const data = c.id === channel.id ? trend(0, 100) : trend(100, 20)
    data.meta.coverage = { channelId: Number(c.id), channelTitle: c.title }
    return data
  })
  expect(snapshot.rows.udn).toEqual({ views: 20, used: 2, total: 2 })
  expect(snapshot.missing).toEqual([])
})

it('keeps unknowns distinct from zero, counts partial coverage, and never requests direct links', async () => {
  const seen: string[] = []
  const snapshot = await youtubeSnapshot(month, { udn: channels, yam: [youtubeOnly['n.yam.com']!] }, async (c) => {
    seen.push(c.id)
    return trend(0, 0)
  })
  expect(seen).toEqual(channels.map((c) => c.id))
  expect(snapshot.rows).toEqual({ udn: { views: 0, used: 1, total: 2 }, yam: { views: null, used: 0, total: 0 } })
  expect(snapshot.missing).toEqual([channels[1].id])
  for (const duplicate of [channel, { ...channel, id: '987' }]) {
    await expect(
      youtubeSnapshot(month, { udn: [channel], other: [duplicate] }, async () => trend(1, 2)),
    ).rejects.toThrow()
  }
})
