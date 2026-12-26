import { expect, it } from 'vitest'
import { summarizeTone, type ToneObservation } from '../src/insights/tone'

const row: ToneObservation = {
  source: '測試來源', target: '甲議題', start: 10, end: 20, unit: 'shares',
  approved: true, consented: true, url: 'https://news.example/a',
  tone: 'positive', basis: '明確支持', count: 7,
}

it('weights all five categories by observed volume, keeping missing classifications', () => {
  const { groups, method } = summarizeTone([
    row, { ...row, url: row.url + '2', tone: 'negative', basis: '明確批評', count: 3 },
    { ...row, url: row.url + '3', tone: 'mixed', basis: '支持與批評並陳', count: 2 },
    { ...row, url: row.url + '4', tone: 'neutral', basis: '僅報導事實', count: 4 },
    { ...row, url: row.url + '5', tone: undefined, count: 1 },
    { ...row, url: row.url + '6', basis: ' ', count: 3 },
  ])
  expect(groups[0]).toMatchObject({
    counts: { positive: 7, negative: 3, mixed: 2, neutral: 4, unknown: 4 },
    total: 20, net: 4, unknownRate: 0.2,
  })
  expect(groups[0].evidence[0]).toEqual({ url: row.url, count: 7, tone: 'positive', basis: row.basis })
  expect(method).toContain('正向聲量減負向聲量')
  expect(method).toContain('不能推論分享者動機或受眾認同')
})

it('keeps equal net values with different totals distinct across periods, units, targets and sources', () => {
  const { groups } = summarizeTone([
    row, { ...row, start: 20, end: 30, count: 12 },
    { ...row, start: 20, end: 30, url: row.url + '2', tone: 'negative', basis: '批評', count: 5 },
    { ...row, unit: 'likes' }, { ...row, target: '乙議題' }, { ...row, source: '乙來源' },
  ])
  expect(groups.map(g => [g.net, g.total])).toEqual([[7, 7], [7, 17], [7, 7], [7, 7], [7, 7]])
})

it('omits unusable observations and distinguishes a measured zero from no source', () => {
  const invalid: Partial<ToneObservation>[] = [
    { approved: false }, { consented: false }, { url: row.url + '?key=private' },
    { source: '' }, { target: ' ' }, { start: 20 }, { end: NaN },
    { count: null }, { count: -1 }, { count: 1.5 }, { count: Infinity },
  ]
  const empty = summarizeTone(invalid.map(patch => ({ ...row, ...patch })))
  expect(empty.groups).toEqual([])
  expect(empty.omitted).toBe(invalid.length)
  expect(empty.message).toBeTruthy()
  expect(summarizeTone([{ ...row, count: 0 }]).groups[0]).toMatchObject({ total: 0, unknownRate: null })
})

it('counts tracking variants once and treats contradictory evidence conservatively', () => {
  const alias = { ...row, url: row.url + '?utm_source=private' }
  const report = summarizeTone([row, alias, { ...alias, tone: 'neutral' }])
  expect(report.groups[0]).toMatchObject({ total: 7, net: 0, unknownRate: 1 })
  expect(JSON.stringify(report)).not.toContain('private')
  expect(summarizeTone([row, { ...alias, count: 5 }, row]).groups).toEqual([])
})
