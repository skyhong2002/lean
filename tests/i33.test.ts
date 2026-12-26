import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Articles } from '../src/insights/Articles'

const data = {
  generatedAt: '2026-12-31T16:10:00Z',
  media: [
    { id: 'pts', name: '公視', last24h: 0 },
    { id: 'cna', name: '中央社', last24h: null },
  ],
}
const useMedia = vi.fn()
vi.mock('../src/live', () => ({ useMedia: () => useMedia() }))
function render(expired = false) {
  useMedia.mockReturnValue({ live: true, expired, data })
  return renderToStaticMarkup(createElement(Articles))
}

it('區分零篇和缺資料，並連到同一期間的媒體清單及台北兩日事件表', () => {
  const html = render()
  expect(html).toContain('公視</a></dt><dd>0 篇</dd>')
  expect(html).toContain('中央社</a></dt><dd>缺資料</dd>')
  expect(html).toContain('https://tag.observe.tw/media/pts/?hours=24')
  expect(html).toContain('/event/?day=2026-12-31')
  expect(html).toContain('/event/?day=2027-01-01')
})

it('過期時移除舊篇數及日期，保留公開事件表入口', () => {
  const html = render(true)
  expect(html).not.toContain('<dd>')
  expect(html).not.toContain('?day=')
  expect(html).toContain('https://tag.observe.tw/event/')
})
