import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MEDIA } from '../src/catalog'
import { Compare } from '../src/community/Compare'
import { VERSION, type Report } from '../src/community/types'
import { observationPeriod } from '../src/model'

const period = observationPeriod(new Date('2026-02-01'))
const windowInfo = { period, version: VERSION, recruitment: '', start: '', end: '', updatedAt: '' }
const reports: Report[] = [{
  id: MEDIA[0].id, total: 30, sample: null,
  counts: { blue: 10, green: 15, white: 0, red: 0, varies: 0, unclear: 0, unsure: 5, unfamiliar: 0, skip: 5 },
}]
const ballot = {
  media: MEDIA, period, reports, windowInfo,
  answers: { [MEDIA[0].id]: ['blue', 'green'], [MEDIA[1].id]: ['skip'], [MEDIA[2].id]: ['unsure'] },
} as const

it('shows only selected labels for answered media on request, including partial availability', () => {
  const html = renderToStaticMarkup(createElement(Compare, ballot))
  expect(html).toContain('<details>')
  expect(html).toContain('偏藍　10 / 30 份')
  expect(html).toContain('偏綠　15 / 30 份')
  expect(html).not.toContain('偏白')
  expect(html).not.toContain(MEDIA[1].name)
  expect(html).toContain(MEDIA[2].name)
  expect(html).toContain('同期結果尚未公開')
  expect(html).not.toContain(MEDIA[3].name)
})

it('withholds mismatched, unavailable or empty reports and hides comparisons before answering', () => {
  for (const change of [
    { windowInfo: undefined }, { windowInfo: { ...windowInfo, version: 'other' } },
    { period: observationPeriod(new Date('2026-02-02')) }, { reports: [] },
    { reports: [{ ...reports[0], total: 0 }] }, { reports: [{ ...reports[0], id: MEDIA[1].id }] },
  ]) {
    const html = renderToStaticMarkup(createElement(Compare, { ...ballot, ...change }))
    expect(html).toContain('沒有同期間')
    expect(html).not.toContain('偏藍')
  }
  expect(renderToStaticMarkup(createElement(Compare, { ...ballot, answers: { [MEDIA[0].id]: ['skip'] } }))).toBe('')
})
