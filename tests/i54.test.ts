import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Statements, type Statement } from '../src/topics/Statements'

const a: Statement = {
  premise: '同一提案', speaker: '甲', claim: '保留', context: '首次說明會',
  date: '2024-02-29', url: 'https://news.example/a',
}
const b = { ...a, speaker: '乙', claim: '刪除', context: '第二次說明會', date: '2024-03-01', url: 'https://news.example/b' }

function render(...items: Statement[]) {
  return renderToStaticMarkup(createElement(Statements, { items }))
}

it('withholds the whole comparison if either side lacks context or addresses a different premise', () => {
  for (const patch of [{ premise: '其他提案' }, { premise: '' }, { speaker: '甲 ' }, { claim: ' ' },
    { context: '' }, { date: '2024-02-30' }, { url: 'javascript:void(0)' }, { url: 'https://id@news.example/a' }]) {
    expect(render(a, { ...b, ...patch })).not.toMatch(/<article|<a |<button/)
  }
  expect(render()).toContain('目前沒有足夠的來源')
  expect(render(a)).not.toContain(a.claim)
})

it('rotates intact statements and offers reservations without preselecting a position', () => {
  const random = vi.spyOn(Math, 'random')
  try {
    for (const [first, last] of [[a, b], [b, a]]) {
      random.mockReturnValue(first === a ? 0 : 0.99)
      const html = render(a, b)
      const cards = html.split('<article>').slice(1)
      expect(cards).toHaveLength(2)
      for (const [index, item] of [first, last].entries()) {
        for (const value of [item.speaker, item.date, item.context, item.url, item.claim, '較認同', '部分認同']) {
          expect(cards[index].split('</article>')[0]).toContain(value)
        }
      }
      for (const value of [a.premise, '輪換順序', '都不認同', '資訊不足', '不會上傳', '不代表長期支持']) {
        expect(html).toContain(value)
      }
      expect(html).not.toContain('aria-pressed="true"')
    }
  } finally {
    random.mockRestore()
  }
})
