import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MEDIA } from '../src/catalog'
import { Tiers, moveTier, tierText } from '../src/expressions/Tiers'

const media = MEDIA.slice(0, 4)
const [a, b, c, d] = media
const period = '2026/11/01 – 2026/11/28'

describe('personal recommendation tiers', () => {
  it('moves, reclassifies and reverses a single change without disturbing peers', () => {
    const values = { [a.id]: 'yes' }
    const placed = moveTier(values, { id: b.id, from: '', to: 'yes' })
    expect(placed).toEqual({ [a.id]: 'yes', [b.id]: 'yes' })
    const edited = moveTier(placed, { id: b.id, from: 'yes', to: 'no' })
    expect(edited[b.id]).toBe('no')
    const restored = moveTier(edited, { id: b.id, from: 'no', to: 'yes' })
    expect(restored).toEqual(placed)
    expect(moveTier(restored, { id: b.id, from: 'yes', to: '' })).toEqual(values)
    expect(values).toEqual({ [a.id]: 'yes' })
  })

  it('ignores repeated, stale and invalid moves', () => {
    const values = { [a.id]: 'yes' }
    for (const [from, to] of [['yes', 'yes'], ['no', ''], ['yes', 'green']]) {
      expect(moveTier(values, { id: a.id, from, to })).toBe(values)
    }
  })

  it('exports only opted-in, classified outlets in tier order, with the basis and period', () => {
    const values = { [a.id]: 'no', [b.id]: 'yes', [c.id]: 'yes', [d.id]: 'depends', other: 'yes' }
    const selection = new Set([a.id, b.id, c.id, 'other'])
    const text = tierText(media, values, selection, period)
    expect(text).toContain('分層依據｜我有多願意向朋友推薦各家媒體的台灣政治新聞')
    expect(text).toContain(period)
    expect(text).toContain('會推薦｜' + b.name + '、' + c.name + '\n不會推薦｜' + a.name)
    expect(text).not.toContain(d.name)
    expect(text).not.toContain('other')
    expect(tierText(media, values, new Set(), period)).toBe('')
    expect(tierText(media, values, selection, '')).toBe('')
    expect(tierText(media, { [d.id]: 'green' }, new Set([a.id, d.id]), period)).toBe('')
  })

  it('renders a named non-drag control per outlet and leaves sharing opt-in', () => {
    const props = { media, values: { [a.id]: 'yes', [b.id]: 'no' }, period, onChange() {} }
    const html = renderToStaticMarkup(createElement(Tiers, props))
    expect(html.match(/<select /g)).toHaveLength(media.length)
    for (const m of media) expect(html).toContain('aria-label="' + m.name + ' 的推薦程度"')
    expect(html).toContain('aria-label="未分類"')
    expect(html.match(/type="checkbox"/g)).toHaveLength(2)
    expect(html).not.toContain('checked=""')
    expect(html).not.toContain('下載分層文字')
    const empty = renderToStaticMarkup(createElement(Tiers, { ...props, media: [] }))
    expect(empty).toContain('目前沒有可供分層的媒體資料')
  })
})
