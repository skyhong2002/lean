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
