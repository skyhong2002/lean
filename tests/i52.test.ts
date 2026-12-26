import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Background, type Evidence } from '../src/topics/Background'

const document: Evidence = {
  title: '會議紀錄', url: 'https://docs.example/view?id=1#p3', date: '2024-02-29',
  kind: 'fact', context: '會議於前一天召開。', locator: '第 3 段',
}
const render = (...items: Evidence[]) => renderToStaticMarkup(createElement(Background, { items }))

it('keeps sources, context and corrections together in chronological order', () => {
  const html = render({ ...document, kind: 'correction', date: '2024-03-01' }, document,
    { ...document, kind: 'claim' }, { ...document, kind: 'disputed' })
  expect(html).toMatch(/<details[^>]*><summary>.*已確認事實.*當事方主張.*仍有爭議.*修正紀錄/)
  expect(html).toContain(document.context)
  expect(html).toContain(`href="${document.url}" target="_blank" rel="noopener noreferrer">會議紀錄（第 3 段）`)
})

it('omits untraceable material, keeps visible text inert and reports unavailable sources', () => {
  for (const url of ['javascript:alert(1)', 'http://docs.example', 'https://', 'https://user@docs.example']) {
    expect(render({ ...document, url })).not.toContain('<a ')
  }
  const html = render({ ...document, locator: ' ' }, { ...document, date: '2023-02-29' },
    { ...document, context: '<script>test()</script>' })
  expect(html.match(/<a /g)).toHaveLength(1)
  expect(html).not.toContain('<script>')
  expect(html).toContain('部分資料不完整')
  expect(render()).toContain('目前沒有可供核對的背景資料')
})
