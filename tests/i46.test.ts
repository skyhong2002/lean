import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Material } from '../server/curation.ts'
import { pickArticle, Rounds } from '../src/topics/Rounds'

const item: Material = {
  id: 'internal', version: 1, source: '測試報', url: 'https://news.example/test',
  excerpt: '授權段落', context: '背景摘要', publishedAt: 10, checkedAt: 20, status: 'active',
  period: { start: 10, end: 20 }, candidates: ['測試報'],
  rationale: '選入原因', duplicates: '無', gaps: '無', corrections: '無',
  license: { reference: 'reference', approved: true, startsAt: 0, expiresAt: Date.UTC(2100, 0) },
}
function render(items: Material[]) {
  return renderToStaticMarkup(createElement(Rounds, { items }))
}

it('keeps up to three distinct articles in the chosen order and allows deselection', () => {
  const picks = [3, 1, 0, 2].reduce(pickArticle, [] as number[])
  expect(picks).toEqual([3, 1, 0])
  expect(pickArticle(pickArticle(picks, 1), 2)).toEqual([3, 0, 2])
})

it('does not offer a session when no articles are licensed for use now', () => {
  const { license } = item
  const items: Material[] = [
    { ...item, status: 'withdrawn' },
    { ...item, license: { ...license, approved: false } },
    { ...item, license: { ...license, expiresAt: 1 } },
    { ...item, license: { ...license, startsAt: Date.UTC(2099, 0) } },
  ]
  for (const list of [[], items]) {
    expect(render(list)).toContain('目前沒有')
    expect(render(list)).not.toMatch(/<button|授權段落/)
  }
})

it('waits for explicit selection without exposing source hints or timing readers by default', () => {
  const html = render([item])
  expect(html).toContain('文章 1')
  expect(html).toContain('aria-pressed="false"')
  expect(html).toMatch(/<button[^>]+disabled[^>]*>開始回合/)
  expect(html).not.toMatch(/internal|測試報|example|授權段落|背景摘要|checked=|<article/)
})
