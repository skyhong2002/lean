import { expect, it } from 'vitest'
import { interactionTimeline, type InteractionSnapshot, type SnapshotPolicy } from '../src/insights/snapshots'

const policy: SnapshotPolicy = {
  source: 'fixture', approved: true, fields: ['likes', 'shares', 'comments'],
  intervalMs: 10, retentionMs: 100, validFrom: 10, validUntil: 300,
}
const first: InteractionSnapshot = {
  source: policy.source, linkId: 'https://example.org/a', observedAt: 20,
  status: 'observed', likes: 0, shares: 3, comments: null,
}
const unknown = { likes: null, shares: null, comments: null }

it('separates sources and links, preserves decreases and distinguishes zero from missing', () => {
  const next = { ...first, observedAt: 30, shares: 1, comments: 5, author: 'unrelated' }
  const rows = [next, { ...first, source: 'other' }, { ...first, linkId: 'b' }, first]
  const points = interactionTimeline(rows, first.linkId, policy, 30)
  expect(points).toEqual([
    { ...first, delta: unknown },
    { ...first, observedAt: 30, shares: 1, comments: 5, delta: { likes: 0, shares: -2, comments: null } },
  ])
  expect(rows[0]).toBe(next)
})

it.each(['missing', 'deleted', 'outage'] as const)('breaks comparisons across %s', status => {
  const gap = { ...first, ...unknown, observedAt: 30, status }
  const rows = [first, gap, { ...first, observedAt: 40 }, { ...first, observedAt: 50, shares: 7 }]
  const points = interactionTimeline(rows, first.linkId, policy, 50)
  expect(points[1]).toEqual({ ...gap, delta: unknown })
  expect(points[2].delta).toEqual(unknown)
  expect(points[3].delta.shares).toBe(4)
})

it('requires current authorization, permitted fields, retention and cadence', () => {
  for (const change of [
    { approved: false }, { validUntil: 30 }, { validFrom: 31 }, { fields: ['shares'] as const },
    { intervalMs: 0 }, { retentionMs: 0 }, { retentionMs: Infinity },
  ]) {
    expect(interactionTimeline([first], first.linkId, { ...policy, ...change }, 30)).toEqual([])
  }
  expect(interactionTimeline([first], first.linkId, null, 30)).toEqual([])
  for (const observedAt of [20, 29]) {
    expect(interactionTimeline([first, { ...first, observedAt }], first.linkId, policy, 30)).toEqual([])
  }
})

it('excludes expired, pre-approval and future values even from the baseline', () => {
  const rows = [9, 20, 30, 130].map(observedAt => ({ ...first, observedAt }))
  expect(interactionTimeline(rows, first.linkId, policy, 120)).toEqual([
    { ...first, observedAt: 30, delta: unknown },
  ])
  expect(interactionTimeline(rows, first.linkId, policy, 20)).toEqual([{ ...first, delta: unknown }])
})

it('rejects malformed counts and contradictory states', () => {
  for (const change of [
    { likes: -1 }, { comments: 1.5 }, { shares: NaN }, { likes: 2 ** 53 }, { status: 'deleted' as const }, unknown,
  ]) {
    expect(interactionTimeline([{ ...first, ...change }], first.linkId, policy, 30)).toEqual([])
  }
})
