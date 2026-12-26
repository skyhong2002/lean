import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Related, type RelatedLink } from '../src/topics/Related'

const useMedia = vi.fn()
vi.mock('../src/live', () => ({ useMedia: () => useMedia() }))
const link: RelatedLink = {
  mediaId: 'pts', period: '2026/12/20', title: '測試事件',
  url: 'https://tag.observe.tw/eve/123/headlines/', verified: true,
}

function render(items: RelatedLink[], expired = false) {
  useMedia.mockReturnValue({ media: [{ id: 'pts', name: '公視最新名稱' }], expired })
  return renderToStaticMarkup(createElement(Related, { items }))
}

it('以名冊的名稱和核對期間顯示同題標題對照，另開分頁且不傳送來源', () => {
  const html = render([link, { ...link, verified: false }])
  expect(html).toContain('公視最新名稱（2026/12/20）')
  expect(html).toContain(link.title)
  expect(html.match(/<a /g)).toHaveLength(1)
  expect(html).toContain(`href="${link.url}" target="_blank" rel="noopener noreferrer"`)
})

it('不強配未核對、缺資料、名冊過期或夾帶參數的連結', () => {
  const invalid = render([
    { ...link, verified: false }, { ...link, mediaId: 'unknown' },
    { ...link, period: ' ' }, { ...link, title: '' },
    ...[link.url + '?answer=blue', link.url + '#user', link.url.replace('.tw/', '.tw.example/'),
      'https://tag.observe.tw/event/'].map(url => ({ ...link, url })),
  ])
  for (const html of [invalid, render([]), render([link], true)]) {
    expect(html).toContain('目前沒有可核對的同題報導')
    expect(html).not.toContain('href=')
    expect(html).not.toContain(link.title)
  }
})
