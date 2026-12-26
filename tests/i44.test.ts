import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Material } from '../server/curation.ts'
import { answerRound, Blind } from '../src/topics/Blind'

const article: Material = {
  id: 'private-id', version: 1, source: '甲報(台灣)+', url: 'https://www.news.example/report',
  context: '會後，甲報(台灣)+公布訪談。NEWS.EXAMPLE',
  excerpt: '甲報(台灣)+記者整理：https://www.news.example/report。另見 https://other.example。摘要如下。',
  publishedAt: 10, checkedAt: 20, status: 'active', period: { start: 10, end: 20 },
  candidates: ['甲報(台灣)+', '乙報'], rationale: '選材紀錄', duplicates: '無', gaps: '無', corrections: '無',
  license: { reference: 'private-reference', approved: true, startsAt: 0, expiresAt: Date.UTC(2100, 0) },
}

function render(item: Material) {
  return renderToStaticMarkup(createElement(Blind, { item }))
}

it('keeps later changes separate from the blind choice, including skips', () => {
  const initial = { original: null, choices: [] }
  expect(answerRound(initial, 'reveal')).toEqual(initial)
  const first = answerRound(answerRound(initial, 'blue'), 'green')
  const revealed = answerRound(first, 'reveal')
  expect(revealed).toEqual({ original: ['blue', 'green'], choices: [] })
  const revised = answerRound(revealed, 'unsure')
  expect(revised).toEqual({ original: ['blue', 'green'], choices: ['unsure'] })
  expect(answerRound(revised, 'reveal')).toEqual(revised)
  expect(answerRound(revised, 'clear')).toEqual(revealed)
  expect(answerRound(answerRound(first, 'skip'), 'unclear')).toEqual({ original: ['skip'], choices: ['unclear'] })
})

it('conceals source hints in the initial markup and keeps context and non-answer options', () => {
  const html = render(article)
  expect(html).not.toMatch(/甲報|乙報|example|private-|選材紀錄|<a |<img/i)
  for (const text of ['公布訪談', '摘要如下', '無法判斷', '略過並揭曉', '開發者工具']) {
    expect(html).toContain(text)
  }
})

it('withholds withdrawn and unlicensed text', () => {
  const { license } = article
  for (const patch of [{ status: 'withdrawn' as const }, { license: { ...license, approved: false } },
    { license: { ...license, expiresAt: 1 } }]) {
    const html = render({ ...article, ...patch })
    expect(html).toContain('無法提供盲測')
    expect(html).not.toMatch(/公布訪談|摘要如下|<button/)
  }
})
