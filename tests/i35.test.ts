import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { MEDIA } from '../src/catalog'
import { Insights } from '../src/insights/Insights'

let media = MEDIA
vi.mock('../src/live', () => ({
  useMedia: () => ({ media, live: false }),
  DirectoryStatus: () => null,
}))

it('三個分頁各自連到對應的面板，初始只顯示來源對照', () => {
  media = MEDIA
  const html = renderToStaticMarkup(createElement(Insights))
  for (const id of ['articles', 'channels', 'traffic']) {
    expect(html).toContain(`role="tab" id="tab-${id}" aria-controls="panel-${id}"`)
    expect(html).toContain(`role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}"`)
  }
  expect(html.match(/aria-selected="true"/g)).toHaveLength(1)
  expect(html).toContain('aria-controls="panel-traffic" aria-selected="true"')
  expect(html.match(/role="tabpanel"[^>]* hidden=/g)).toHaveLength(2)
  expect(html).toContain(`共 ${MEDIA.length} 家媒體`)
  expect(html).toContain('作答回顧 28 天')
})

it('名單中斷時不把家數當成零', () => {
  media = []
  const html = renderToStaticMarkup(createElement(Insights))
  expect(html).toContain('目前無法取得作答名單')
  expect(html).not.toContain('共 0 家媒體')
})
