import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MEDIA } from '../src/catalog'
import { Parallel } from '../src/community/Parallel'
import { VERSION, type Report } from '../src/community/types'

const windowInfo = {
  period: '2026/11/01 – 2026/11/28', version: VERSION, recruitment: '站內自願參與',
  start: '2026-11-28T00:00:00+08:00', end: '2026-11-28T23:59:59+08:00', updatedAt: '2026-11-29T00:00:00Z',
}
const reports: Report[] = MEDIA.slice(0, 2).map(({ id }) => ({
  id, total: 20, sample: null,
  counts: { blue: 5, green: 10, white: 0, red: 0, varies: 0, unclear: 0, unsure: 0, unfamiliar: 0, skip: 5 },
}))

it('offers only available media for the selected period and waits for reader selection', () => {
  const html = renderToStaticMarkup(createElement(Parallel, {
    media: MEDIA, windowInfo, reports: [...reports, { ...reports[0], id: MEDIA[2].id, total: 0 }],
  }))
  expect(html).toContain(windowInfo.period)
  expect(html.match(/type="checkbox"/g)).toHaveLength(2)
  expect(html).not.toContain(MEDIA[2].name)
  expect(html).not.toContain('<table')
})

it('withholds comparison without two distinct media or with an incompatible question version', () => {
  for (const props of [
    { reports: [reports[0], reports[0]], windowInfo },
    { reports, windowInfo: { ...windowInfo, version: 'other' } },
  ]) {
    const html = renderToStaticMarkup(createElement(Parallel, { ...props, media: MEDIA }))
    expect(html).toContain('無法比較')
    expect(html).not.toContain('checkbox')
  }
})
