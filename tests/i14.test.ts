import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Badge, badgeChoices, drawBadge } from '../src/expressions/Badge.tsx'

const media = ['甲', '乙', '丙', '丁', '戊', '己'].map(id => ({
  id, name: id + '報', scope: '', aliases: [], url: '',
}))
const period = '本期測試期間'
const values = { 甲: 'oppose', 乙: 'support', 丙: 'reserve', 丁: 'skip', 戊: 'favorite', 庚: 'support' }

describe('個人識別圖', () => {
  it('only offers explicit support and opposition for current media, with no default preview', () => {
    expect(badgeChoices(media, values)).toEqual([
      { id: '甲', name: '甲報', stance: '我反對' },
      { id: '乙', name: '乙報', stance: '我支持' },
    ])
    const html = renderToStaticMarkup(createElement(Badge, { media, values, period }))
    expect(html.match(/type="radio"/g)).toHaveLength(2)
    expect(html).not.toMatch(/checked|canvas|download|丙報|丁報|戊報|己報/)
  })

  it('explains how to start when no answers qualify', () => {
    const html = renderToStaticMarkup(createElement(Badge, { media, values: { 甲: 'reserve' }, period }))
    expect(html).toContain('尚無可製圖的回答')
    expect(html).not.toMatch(/radio|download/)
  })

  it.each(badgeChoices(media, values))('draws only $stance$name with the period and disclaimer', choice => {
    const lines: string[] = []
    const context = {
      fillText(text: string) { lines.push(text) },
      fillRect() {}, beginPath() {}, roundRect() {}, moveTo() {}, lineTo() {}, fill() {},
    }
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement
    drawBadge(canvas, { ...choice, period })
    expect(canvas.width).toBe(canvas.height)
    expect(lines).toEqual([period, choice.stance, choice.name, '個人表態，不代表 Lean 立場'])
  })
})
