import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Agenda, agendaRows, type AgendaItem } from '../src/topics/Agenda'

const now = Date.parse('2026-01-02T16:00:00Z')
const item: AgendaItem = {
  id: 'a', version: 1, subject: '甲', publishedAt: now - 1000, opensAt: now, closesAt: now + 1000,
  status: 'published', activity24h: null,
}

it('waits for both publication and opening, then removes the poll exactly at closing', () => {
  const later = { ...item, id: 'b', publishedAt: now + 500 }
  const items = [item, later]
  expect(agendaRows(items, now - 1, false)).toEqual({ rows: [], next: now })
  expect(agendaRows(items, now, false)).toEqual({ rows: [item], next: now + 500 })
  expect(agendaRows(items, now + 500, false)).toEqual({ rows: [later, item], next: item.closesAt })
  expect(agendaRows(items, item.closesAt, false)).toEqual({ rows: [], next: Infinity })
})

it('omits inactive and malformed polls from both views', () => {
  const invalid: AgendaItem[] = [
    { ...item, status: 'withdrawn' }, { ...item, status: 'pending' }, { ...item, opensAt: item.closesAt },
    { ...item, publishedAt: NaN }, { ...item, closesAt: 9e15 }, { ...item, version: 0 }, { ...item, subject: ' ' },
  ]
  for (const popular of [true, false]) expect(agendaRows(invalid, now, popular)).toEqual({ rows: [], next: Infinity })
})

it('keeps unranked polls available after valid counts including zero, breaking ties by recency', () => {
  const items = [
    item, { ...item, id: 'b', activity24h: 0, publishedAt: now - 2000 },
    { ...item, id: 'c', activity24h: 30, publishedAt: now - 3000 },
    { ...item, id: 'd', activity24h: 30, publishedAt: now - 2500 },
    { ...item, id: 'e', activity24h: Infinity, publishedAt: now },
  ]
  expect(agendaRows(items, now, true).rows.map(row => row.id)).toEqual(['d', 'c', 'b', 'e', 'a'])
  expect(agendaRows(items, now, false).rows.map(row => row.id)).toEqual(['e', 'a', 'b', 'd', 'c'])
  expect(items.map(row => row.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
})

it('offers labeled controls and Taipei times without implying popularity when counts are absent', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    const render = (...items: AgendaItem[]) => renderToStaticMarkup(createElement(Agenda, { items, onChoose: vi.fn() }))
    expect(render()).toContain('目前沒有開放作答的議題')
    const html = render(item)
    expect(html).toMatch(/aria-pressed="true">最新.*aria-pressed="false">熱門/)
    expect(html).toContain('過去 24 小時的作答數')
    expect(html).toContain('目前沒有熱門排序資料')
    expect(html).toMatch(/23:59:59.*00:00:01.*截止/)
    expect(html).toContain('查看背景並作答')
    expect(render({ ...item, activity24h: 0 })).not.toContain('目前沒有熱門排序資料')
  } finally {
    clock.mockRestore()
  }
})
