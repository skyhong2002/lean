import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ALL_MEDIA } from '../src/catalog'
import { CARD_SIZE, cardPage, cardText } from '../src/card'
import { selectedRows } from '../src/exportData'
import { filterMedia } from '../src/expressions/useMediaList'
import { summary, type Answers } from '../src/model'
import { Results } from '../src/Results'

it('finds outlets by alias, normalized Chinese and Latin names without changing catalogue order', () => {
  expect(filterMedia(ALL_MEDIA, '  ')).toBe(ALL_MEDIA)
  expect(filterMedia(ALL_MEDIA, '新頭殼').map(m => m.id)).toEqual(['newtalk'])
  expect(filterMedia(ALL_MEDIA, 'ＴＡＩＰＥＩ times').map(m => m.id)).toContain('taipeitimes')
  expect(filterMedia(ALL_MEDIA, '臺視').map(m => m.id)).toContain('ttv')
})

it('paginates only opted-in answers with no omissions or duplicate rows and clamps after removal', () => {
  const answers: Answers = Object.fromEntries(ALL_MEDIA.map(m => [m.id, ['unsure']]))
  const checked = new Set(ALL_MEDIA.slice(1).map(m => m.id))
  const rows = selectedRows(ALL_MEDIA, answers, checked)
  expect(rows).toHaveLength(ALL_MEDIA.length - 1)
  const pages = Array.from({length:cardPage(rows, 0).count}, (_, i) => cardPage(rows, i))
  expect(pages.length).toBeGreaterThan(1)
  expect(pages.flatMap(page => page.items)).toEqual(rows)
  for (const {items} of pages) {
    expect(items.length).toBeLessThanOrEqual(CARD_SIZE)
    const text = cardText(items, '本期')
    expect(text).not.toContain(ALL_MEDIA[0].name + '　')
    for (const item of items) expect(text).toContain(item.name + '　有接觸但難判斷')
  }
  expect(cardPage(rows.slice(0, 1), pages.length - 1)).toEqual({index:0, count:1, items:rows.slice(0, 1)})
  expect(cardPage([], 2).items).toEqual([])
})

it('shows every answer in results and keeps the long pending list expandable after the contribution prompt', () => {
  const last = ALL_MEDIA.at(-1)!
  const report = summary(ALL_MEDIA, {[last.id]: ['unfamiliar']})
  const html = renderToStaticMarkup(createElement(Results, {
    period:'本期', report, canReset:true, community:'自願提交',
    onClear() {}, onClearAll() {}, onEdit() {}, onShare() {},
  }))
  expect(html).toContain('已答 1 / ' + ALL_MEDIA.length + ' 家')
  expect(html.indexOf('自願提交')).toBeLessThan(html.indexOf('依觀察標籤分組'))
  expect(html).toContain('修改' + last.name)
  expect(html.match(/aria-label="標註/g)).toHaveLength(8)
  expect(html).toContain(`顯示其餘 ${ALL_MEDIA.length - 9} 家`)
})
