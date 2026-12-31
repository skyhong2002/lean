import { expect, it } from 'vitest'
import { indexLinks, normalizeLink, type LinkObservation } from '../src/insights/links'

const canonical = 'https://news.example/A'
const article: LinkObservation = {
  approved: true, url: canonical, source: 'article', observedAt: '2026-12-01T08:00:00+08:00',
}

it('groups tracking variants, keeping provenance without sharer data or query values', () => {
  const post = {
    ...article, source: 'official-post' as const, sharer: 'private',
    url: 'https://NEWS.example:443/A?UTM_source=private&fbclid=private',
  }
  const index = indexLinks([article, post])
  expect(index.groups).toEqual([{ canonical, observations: [
    { url: canonical, source: 'article', observedAt: '2026-12-01T00:00:00.000Z', evidence: 'same-url', trackingRemoved: false },
    { url: canonical, source: 'official-post', observedAt: '2026-12-01T00:00:00.000Z', evidence: 'same-url', trackingRemoved: true },
  ] }])
  expect(JSON.stringify(index)).not.toContain('private')
  expect(index.correction).toContain('/issues/new')
})

it.each(['short-link', 'redirect', 'revision'] as const)('requires a reviewed target for each %s', evidence => {
  const alias = { ...article, url: 'https://go.example/a' }
  const match = { approved: true, canonical, evidence }
  const { groups } = indexLinks([article, { ...alias, match }])
  expect(groups).toHaveLength(1)
  expect(groups[0].observations[1]).toMatchObject({ url: alias.url, evidence })
  for (const pending of [undefined, { ...match, approved: false }, { ...match, canonical: canonical + '?key=private' }]) {
    const index = indexLinks([article, { ...alias, match: pending }])
    expect(index.groups.map(g => g.canonical)).toEqual([canonical, alias.url])
    expect(JSON.stringify(index)).not.toContain('private')
  }
})

it('omits unapproved, undated or ambiguous records and rejects unsafe URLs', () => {
  for (const url of ['javascript:void(0)', '//news.example', 'https://127.1', 'https://[::1]',
    'https://user:private@news.example/', canonical + '#private', canonical + '?gclid=x&id=private',
  ]) expect(normalizeLink(url)).toBeNull()
  const index = indexLinks([
    { ...article, approved: false }, { ...article, url: canonical + '?token=private' },
    { ...article, observedAt: '2026-12-01' },
  ])
  expect(index).toMatchObject({ groups: [], omitted: 3 })
  expect(JSON.stringify(index)).not.toContain('private')
})

it('checks calendar dates before converting the source timezone to UTC', () => {
  const stamps = [
    '2026-02-29T00:00:00+08:00', '2026-02-30T00:00:00Z', '2026-04-31T09:40:00-05:00',
    '2024-02-29T00:01:00+08:00', '2026-12-31T23:59:59.000-02:00',
  ]
  const result = indexLinks(stamps.map(observedAt => ({ ...article, observedAt })))
  expect(result.omitted).toBe(3)
  expect(result.groups[0].observations.map(row => row.observedAt)).toEqual([
    '2024-02-28T16:01:00.000Z', '2027-01-01T01:59:59.000Z',
  ])
})

it.each(['t', ' '])('keeps previously accepted timestamps with separator %s', separator => {
  const observedAt = '2026-12-01' + separator + '08:00:00+08:00'
  expect(indexLinks([{ ...article, observedAt }]).omitted).toBe(0)
  expect(indexLinks([{ ...article, observedAt: observedAt.replace('12-01', '11-31') }]).omitted).toBe(1)
})

it('does not let permissive date parsing roll ambiguous source days into the next month', () => {
  const stamps = ['2026-2-29 00:00:00Z', '2026/11/31 00:00:00Z', ' 2026-11-31 00:00:00Z']
  const result = indexLinks(stamps.map(observedAt => ({ ...article, observedAt })))
  expect(result).toMatchObject({ groups: [], omitted: stamps.length })
  const leap = { ...article, observedAt: '2024/2/29 00:00:00+08:00' }
  expect(indexLinks([leap]).groups[0].observations[0].observedAt).toBe('2024-02-28T16:00:00.000Z')
})
