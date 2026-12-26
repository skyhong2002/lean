import { expect, it } from 'vitest'
import { articleSpectrum, type SpectrumArticle } from '../src/insights/spectrum'

const selection = { source: '資料集', topic: '議題', proposition: '命題甲', selection: '專題報導' }
const scope = { ...selection, start: 10, end: 20 }
const article: SpectrumArticle = {
  ...selection, medium: '甲報', approved: true, url: 'https://news.example/a',
  stance: 'support', publishedAt: 10, basis: '明確贊成',
}

it('plots support among classified articles against all articles and keeps evidence for each table row', () => {
  const records = (['support', 'oppose', 'neutral', 'mixed', 'unknown'] as const).map(stance =>
    ({ ...article, stance, basis: stance, url: article.url + stance }))
  const view = articleSpectrum(records, scope)
  expect(view.scope).toEqual(scope)
  expect(view.axes).toEqual({ x: view.columns.supportPercent, y: view.columns.total })
  expect(view.points).toEqual([{ medium: '甲報', x: 25, y: 5 }])
  expect(view.rows[0]).toMatchObject({
    medium: '甲報', total: 5, support: 1, classified: 4, unknown: 1, supportPercent: 25, unknownPercent: 20,
  })
  expect(view.rows[0].evidence).toHaveLength(5)
  expect(view.rows[0].evidence[3]).toMatchObject({ url: article.url + 'mixed', label: '混合', basis: 'mixed' })
})

it('counts each normalized URL once per outlet and distinguishes disagreement from zero support', () => {
  const view = articleSpectrum([
    article, { ...article, url: article.url + '?utm_source=private' },
    { ...article, stance: 'oppose' }, { ...article, medium: '乙報', stance: 'neutral' },
  ], scope)
  expect(view.points).toEqual([{ medium: '乙報', x: 0, y: 1 }])
  expect(view.rows[0]).toMatchObject({ total: 1, unknownPercent: 100, supportPercent: null })
  expect(view.rows[0].evidence[0].label).toBe('未知')
  expect(article.stance).toBe('support')
  expect(JSON.stringify(view)).not.toContain('private')
})

it('excludes unrelated, unsafe and unapproved records and discloses missing data', () => {
  const excluded: Partial<SpectrumArticle>[] = [
    { source: '其他來源' }, { topic: '其他議題' }, { proposition: '命題乙' }, { selection: '社論' },
    { publishedAt: 9 }, { publishedAt: 20 }, { publishedAt: NaN }, { approved: false },
    { medium: '' }, { basis: ' ' }, { url: article.url + '?token=private' },
  ]
  const view = articleSpectrum(excluded.map(patch => ({ ...article, ...patch })), scope)
  expect(view).toMatchObject({ rows: [], points: [] })
  expect(view.message).toContain('尚無')
  for (const patch of [{ proposition: ' ' }, { start: 20 }, { end: Infinity }]) {
    expect(() => articleSpectrum([], { ...scope, ...patch })).toThrow(RangeError)
  }
})
