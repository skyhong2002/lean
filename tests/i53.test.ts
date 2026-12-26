import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Poll, togglePoll, type PollSpec } from '../src/topics/Poll'
import { pollDistribution, type PollEntry } from '../server/pollDistribution'

const revision = { id: 'test-poll', version: 2 }
const poll: PollSpec = {
  ...revision, subject: '測試對象', question: '你的看法？', choices: ['甲', '乙'],
  multiple: false, opensAt: 100, closesAt: 200,
}
const approval = { ...revision, approvedAt: 200 }
function rows(answer: PollEntry['answer'], length: number): PollEntry[] {
  return Array.from({ length }, () => ({ ...revision, submittedAt: 100, consent: true, withdrawn: false, answer }))
}
const entries = [...rows([0], 10), ...rows([1], 10)]

afterEach(() => { vi.useRealTimers() })

it('only offers private answers during the half-open window, with no form submission', () => {
  vi.useFakeTimers()
  function render(now: number, spec = poll) {
    vi.setSystemTime(now)
    return renderToStaticMarkup(createElement(Poll, { poll: spec }))
  }
  expect(render(99)).toContain('尚未開放')
  expect(render(99)).not.toContain('<button')
  const html = render(100)
  for (const text of ['第 2 版', '臺灣時間', '單選', '尚未決定', '略過', '清除選擇', '不會上傳']) {
    expect(html).toContain(text)
  }
  expect(html).not.toMatch(/<form|submit|href=|test-poll/)
  expect(render(199, { ...poll, multiple: true })).toContain('可複選')
  expect(render(200)).toContain('已截止')
  expect(render(200)).not.toContain('<button')
  for (const patch of [{ opensAt: NaN }, { choices: ['甲', '甲 '] }, { choices: ['甲', '略過'] }]) {
    expect(render(150, { ...poll, ...patch })).not.toContain('<button')
  }
})

it('replaces single answers and keeps undecided and skip exclusive even in multiple mode', () => {
  expect(togglePoll([0], 1, false)).toEqual([1])
  const both = togglePoll([0], 1, true)
  expect(both).toEqual([0, 1])
  expect(togglePoll(both, 0, true)).toEqual([1])
  for (const option of ['undecided', 'skip'] as const) {
    expect(togglePoll(both, option, true)).toBe(option)
    expect(togglePoll(option, option, true)).toEqual([])
    expect(togglePoll(option, 1, true)).toEqual([1])
  }
})

it('requires review after closing for the exact revision', () => {
  for (const review of [null, { ...approval, version: 1 }, { ...approval, id: 'other' },
    { ...approval, approvedAt: 199 }, { ...approval, approvedAt: 201 }]) {
    expect(pollDistribution(poll, entries, review, 200)).toBeNull()
  }
  expect(pollDistribution(poll, entries, approval, 199)).toBeNull()
})

it('counts only valid in-window answers with consent still in effect', () => {
  const excluded = [{ consent: false }, { withdrawn: true }, { version: 1 }, { id: 'other' },
    { submittedAt: 99 }, { submittedAt: 200 }, { answer: [] }, { answer: [0, 1] }, { answer: [2] }, { answer: Array<number>(1) }]
    .map(patch => ({ ...entries[0], ...patch }))
  expect(pollDistribution(poll, [...entries, ...excluded], approval, 200)).toEqual({
    ...revision, opensAt: 100, closesAt: 200, multiple: false, total: 20, counts: [10, 10], undecided: 0, skip: 0,
  })
})

it('counts each reply once, including explicit skips and undecided', () => {
  const mixed = [...entries, ...rows([0, 1], 5), ...rows('undecided', 5), ...rows('skip', 5), ...rows([1, 1], 5)]
  expect(pollDistribution({ ...poll, multiple: true }, mixed, approval, 200))
    .toMatchObject({ total: 35, counts: [15, 15], undecided: 5, skip: 5 })
})

it('withholds small totals, cells and complements across all options', () => {
  for (const sample of [entries.slice(1), [...entries, ...rows('skip', 4)], [...entries, ...rows('undecided', 1)],
    [...rows([0], 16), ...rows([1], 4)], [...rows([0, 1], 10), ...rows([0], 6), ...rows([1], 4)]]) {
    expect(pollDistribution({ ...poll, multiple: true }, sample, approval, 200)).toBeNull()
  }
})
