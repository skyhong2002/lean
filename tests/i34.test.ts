import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { MEDIA } from '../src/catalog'
import { Traffic } from '../src/insights/Traffic'

let media = MEDIA
vi.mock('../src/live', () => ({
  useMedia: () => ({ media }),
  DirectoryStatus: () => '目錄狀態',
}))
const render = () => renderToStaticMarkup(createElement(Traffic))

it('保留新聞子網域，僅以不傳送來源的連結開啟本期報表', () => {
  media = MEDIA
  const html = render()
  for (const { url } of MEDIA) {
    const domain = new URL(url).hostname.replace(/^www\./, '')
    expect(html).toContain(`href="https://site.observe.tw/site/${domain}/" target="_blank" rel="noopener noreferrer"`)
  }
  expect(html).not.toContain('/site/cts.com.tw/')
})

it('網域異動或目錄暫停時不顯示舊連結', () => {
  media = [{ ...MEDIA[0], url: 'https://changed.example/' }]
  expect(render()).toContain('尚無核對過的報表')
  expect(render()).not.toContain('/site/')
  media = []
  expect(render()).toContain('目錄狀態')
})
