import { expect, it } from 'vitest'
import { recentTopics, type TopicDecision, type TopicReport } from '../src/topics/candidates'

const first: TopicReport = {
  approved: true, topicId: 'town', storyId: 'a', sourceId: 'city',
  publishedAt: 10, url: 'https://city.example/news/a',
}
const second = { ...first, storyId: 'b', sourceId: 'press', publishedAt: 20, url: 'https://press.example/b' }
const manual: TopicDecision = { topicId: 'town', action: 'manual', reason: '影響偏鄉用水' }

it('counts original sources and reports within the window after removing copies', () => {
  const rows = [
    second, { ...first, url: first.url + '?utm_medium=feed' },
    { ...first, storyId: 'other', publishedAt: 11 },
    { ...first, url: 'https://other.example/copy', publishedAt: 15 },
    { ...first, storyId: 'old', url: 'https://example.org/old', publishedAt: 9 },
    { ...first, storyId: 'old', url: 'https://example.org/update', publishedAt: 19 },
  ]
  const result = recentTopics(rows, [], 10, 20)
  expect(result.candidates).toMatchObject([{
    topicId: 'town', firstAt: 10, lastAt: 20, sources: ['city', 'press'],
    evidence: [{ url: first.url }, { url: second.url }], reason: '期間內有 2 個來源、2 篇不同稿件。',
  }])
  expect(recentTopics(rows.reverse(), [], 10, 20)).toEqual(result)
  for (const duplicate of [{ ...second, sourceId: 'city ' }, { ...second, storyId: 'a' }, { ...second, url: first.url }]) {
    expect(recentTopics([first, duplicate], [], 10, 20).candidates).toEqual([])
  }
})

it('permits a documented single-source addition without bypassing review or recency', () => {
  expect(recentTopics([first], [manual], 10, 20).candidates).toMatchObject([{ reason: '人工補題：影響偏鄉用水' }])
  for (const patch of [
    { approved: false }, { publishedAt: 9 }, { publishedAt: 21 }, { publishedAt: NaN },
    { sourceId: ' ' }, { storyId: '' }, { url: 'https://press.example/path?token=private' },
  ]) {
    expect(recentTopics([{ ...first, ...patch }], [manual], 10, 20)).toMatchObject({
      candidates: [], message: expect.stringContaining('沒有'),
    })
  }
  expect(() => recentTopics([first], [{ ...manual, reason: ' ' }], 10, 20)).toThrow()
  expect(() => recentTopics([first], [manual], 20, 10)).toThrow()
})

it('applies exclusions and deferrals to a merged topic and keeps the evidence traceable', () => {
  const rows = [first, { ...second, topicId: 'district' }, { ...first, topicId: 'district' }]
  const merge: TopicDecision = { action: 'merge', topicId: 'district', into: 'town', reason: '同案' }
  const defer: TopicDecision = { action: 'defer', topicId: 'town', until: 21, reason: '待補件' }
  expect(recentTopics(rows, [merge, defer], 10, 20).candidates).toEqual([])
  expect(recentTopics(rows, [defer, merge], 10, 21).candidates).toMatchObject([{
    topicId: 'town', evidence: [{ topicId: 'town' }, { topicId: 'district' }],
  }])
  expect(recentTopics([...rows].reverse(), [merge, defer], 10, 21)).toEqual(recentTopics(rows, [merge, defer], 10, 21))
  expect(recentTopics(rows, [merge, { ...manual, action: 'exclude' }], 10, 21).candidates).toEqual([])
  expect(() => recentTopics(rows, [merge, { ...merge, into: 'district', topicId: 'town' }], 10, 21)).toThrow()
  expect(() => recentTopics(rows, [manual, defer], 10, 21)).toThrow()
})
