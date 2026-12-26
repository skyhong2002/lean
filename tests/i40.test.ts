import { expect, it } from 'vitest'
import { type LinkObservation } from '../src/insights/links'
import { indexMentions, type TopicAnnotation } from '../src/insights/mentions'

const linkId = 'https://news.example/story'
const article: LinkObservation = {
  approved: true, source: 'article', url: linkId, observedAt: '2026-12-01T00:00:00Z',
}
const person = { id: 'p1', kind: 'person', name: '甲', evidence: '標題' } as const
const event = { id: 'e1', kind: 'event', name: '聽證會', evidence: '首段' } as const
const policy = { id: 'a1', kind: 'policy', name: '方案', evidence: '第三段' } as const
const record: TopicAnnotation = {
  linkId, source: 'article', approved: true, matches: [person, event, policy],
}

it('indexes several targets per item and counts each once across aliases and repeat observations', () => {
  const alias = { ...person, evidence: '第二段別名' }
  const links = [article, { ...article, url: linkId + '?utm_source=private' }]
  const { topics } = indexMentions(links, [{ ...record, matches: [...record.matches, alias, person] }])
  expect(topics.map(topic => topic.kind)).toEqual(['person', 'event', 'policy'])
  expect(topics[0]).toMatchObject({
    count: 1, entries: [{ linkId, evidence: ['標題', '第二段別名'], observations: [{ url: linkId }, { url: linkId }] }],
  })
  expect(JSON.stringify(topics)).not.toContain('private')
  expect(topics[0]).not.toHaveProperty('stance')
})

it('replaces mistaken namesakes, adds omissions and clears false matches without changing the original', () => {
  const second = { ...article, url: linkId + '2' }
  const corrected = [{ ...person, id: 'p2' }, policy]
  const review = { ...record, matches: [person, event], corrected }
  const records = [record, { ...review, linkId: second.url }]
  const { topics } = indexMentions([article, second], records)
  expect(topics.map(t => [t.id, t.count])).toEqual([['p1', 1], ['e1', 1], ['a1', 2], ['p2', 1]])
  expect(topics[3].entries).toMatchObject([{ linkId: second.url, corrected: true }])
  expect(indexMentions([article], [{ ...record, corrected: [] }]).topics).toEqual([])
  expect(record.matches).toHaveLength(3)
})

it('filters by category and source while keeping only matching original links', () => {
  const post = { ...article, url: 'https://go.example/post', source: 'official-post' as const,
    match: { approved: true, canonical: linkId, evidence: 'redirect' as const } }
  const records = [record, { ...record, source: post.source }]
  const filter = { source: post.source, kind: 'event' as const }
  expect(indexMentions([article, post], records, filter).topics).toMatchObject([{
    id: event.id, count: 1, entries: [{ source: post.source, observations: [{ url: post.url }] }],
  }])
  expect(indexMentions([article], records, filter).topics).toEqual([])
})

it('never uses unapproved links or annotations, blank evidence or ambiguous reviews', () => {
  expect(indexMentions([{ ...article, approved: false }], [record]).topics).toEqual([])
  expect(indexMentions([article], [{ ...record, approved: false }]).topics).toEqual([])
  expect(indexMentions([article], [{ ...record, matches: [{ ...person, evidence: ' ' }] }]).message).toBeTruthy()
  expect(() => indexMentions([article], [record, record])).toThrow()
})
