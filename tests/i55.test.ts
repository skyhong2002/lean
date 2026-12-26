import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Quiz, type QuizItem, validQuiz } from '../src/topics/Quiz'

const item: QuizItem = {
  prompt: '會議在哪一天舉行？', options: ['週二', '週三'], correct: 0,
  url: 'https://docs.example/meeting', explanation: '會議紀錄首頁載明週二開會。',
  approved: true, disputed: false,
}
const render = (...items: QuizItem[]) => renderToStaticMarkup(createElement(Quiz, { items }))

it('requires explicit approval, no dispute and a usable source and explanation', () => {
  expect(validQuiz(item)).toBe(true)
  for (const patch of [{ approved: false }, { disputed: true }, { disputed: undefined },
    { prompt: ' ' }, { explanation: '' }, { url: '' }, { url: 'javascript:alert(1)' },
    { url: 'https://user@docs.example' }]) {
    expect(validQuiz({ ...item, ...patch } as QuizItem)).toBe(false)
  }
})

it('requires distinct options and a single valid answer index', () => {
  expect(validQuiz({ ...item, correct: 1 })).toBe(true)
  for (const correct of [-1, 0.5, 2, NaN]) expect(validQuiz({ ...item, correct })).toBe(false)
  for (const options of [[], ['甲'], ['甲', ' '], ['甲', ' 甲']]) {
    expect(validQuiz({ ...item, options })).toBe(false)
  }
})

it('starts collapsed, keeps explanations hidden and allows skipping without voting', () => {
  const disputed = { ...item, prompt: '尚有爭議的問題', disputed: true }
  const html = render(item, disputed)
  expect(html).toMatch(/<details class="blind"><summary>事實理解測驗（選填，共 1 題）/)
  expect(html).toContain(item.prompt)
  expect(html).toContain('略過並看解釋')
  expect(html).not.toContain(disputed.prompt)
  expect(html).not.toContain(item.explanation)
  expect(html).not.toMatch(/<a |<form|aria-pressed="true"/)
  for (const empty of [render(), render(disputed)]) {
    expect(empty).toContain('可直接表態')
    expect(empty).not.toContain('<button')
  }
})
