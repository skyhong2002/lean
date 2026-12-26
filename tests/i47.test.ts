import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { People } from '../src/insights/People'

function periods(from: string, to: string) {
  const html = renderToStaticMarkup(createElement(People, { channelId: '42', from, to }))
  return Array.from(html.matchAll(/href="([^"]+\?[^"]+)"/g), match => {
    const url = new URL(match[1].replaceAll('&amp;', '&'))
    return [url.pathname, url.searchParams.get('date'), url.searchParams.get('days')]
  })
}

test('事件、頻道人物和跨頻道人物沿用含起訖日的期間', () => {
  expect(periods('2024-02-28', '2024-03-01')).toEqual([
    ['/channels/42/ai/days', '2024-03-01', '3'],
    ['/channels/42/people', '2024-03-01', '3'],
    ['/people', '2024-03-01', '3'],
  ])
  expect(periods('2024-02-29', '2024-02-29')[0][2]).toBe('1')
})

test('超出原站人物分析範圍時不擅自縮短期間', () => {
  expect(periods('2024-01-01', '2024-03-30')[0][2]).toBe('90')
  expect(periods('2024-01-01', '2024-03-31')).toEqual([])
})
