import { expect, it } from 'vitest'
import { articleDistribution, type ArticleResponse } from '../server/articleDistribution'

const group = {
  id: 'a', version: 1, medium: 'pts', period: '2026/11/01 – 2026/11/28', question: 'leaning-v1', revealed: false,
}
const rows = Array.from({ length: 25 }, (_, i): ArticleResponse => ({
  ...group, receipt: 'local-' + i, revision: 1, consent: true,
  choices: i < 10 ? ['blue', 'green'] : i < 15 ? ['unclear'] : i < 20 ? ['unsure'] : ['skip'],
}))
const brand = {
  id: group.medium, period: group.period, version: 'media-v1', total: 20,
  counts: { blue: 10, green: 10, white: 0, red: 0, varies: 0, unclear: 0, unsure: 0, unfamiliar: 0, skip: 0 },
}

it('keeps multi-select, unclear, unknown and skips distinct in each phase and revision', () => {
  const after = rows.map((row): ArticleResponse => ({ ...row, revealed: true,
    choices: row.choices?.includes('blue') ? ['red'] : row.choices }))
  const mixed = [...rows, ...after]
  expect(articleDistribution(group, mixed)).toEqual({
    ...group, total: 25, answered: 20, brand: null,
    counts: { blue: 10, green: 10, white: 0, red: 0, unclear: 5, unsure: 5, skip: 5 },
  })
  expect(articleDistribution({ ...group, revealed: true }, mixed)?.counts.red).toBe(10)
  for (const patch of [{ id: 'b' }, { version: 2 }, { medium: 'cna' }, { period: 'other' }, { question: 'other' }]) {
    expect(articleDistribution({ ...group, ...patch }, mixed)).toBeNull()
  }
})

it('applies revisions before validating consent and choices, and honors withdrawal', () => {
  const edit: ArticleResponse = { ...rows[0], revision: 2, choices: ['green'] }
  const history = [edit, ...rows, rows[0]]
  expect(articleDistribution(group, history)?.counts.blue).toBe(9)
  expect(articleDistribution(group, history.reverse())?.counts.blue).toBe(9)
  for (const patch of [{ consent: false }, { choices: null }, { choices: ['skip', 'red'] as const },
    { choices: ['varies'] as const }, { choices: [] }, { revision: 1 }]) {
    expect(articleDistribution(group, [...rows, { ...edit, ...patch }], brand)).toBeNull()
  }
})

it('suppresses small counts, small complements and insufficient non-skip responses', () => {
  expect(articleDistribution(group, rows.slice(0, 24))).toBeNull()
  const almostAll = rows.map((row, i): ArticleResponse => i < 10 ? { ...row, choices: ['blue'] } :
    i < 20 ? { ...row, choices: i < 16 ? ['blue', 'green'] : ['green'] } : row)
  expect(articleDistribution(group, almostAll)).toBeNull()
  expect(articleDistribution(group, rows.slice(1))).toBeNull()
})

it('only pairs a compatible, releasable brand report with the article', () => {
  expect(articleDistribution(group, rows, brand)?.brand).toEqual(brand)
  for (const patch of [{ version: 'other' }, { period: 'other' }, { id: 'cna' }, { total: 19 },
    { counts: { ...brand.counts, red: 1 } }]) {
    expect(articleDistribution(group, rows, { ...brand, ...patch })?.brand).toBeNull()
  }
  const other = { ...group, question: 'leaning-v2' }
  expect(articleDistribution(other, rows.map(row => ({ ...row, ...other })), brand)?.brand).toBeNull()
})

it('keeps brand-only choices out of the article denominator without losing them from the brand', () => {
  const brandOnly = ['varies', 'unfamiliar'] as const
  const extra = brandOnly.flatMap(choice => rows.slice(0, 5).map((row, i): ArticleResponse => ({
    ...row, receipt: choice + i, choices: [choice],
  })))
  const paired = { ...brand, total: 30, counts: { ...brand.counts, varies: 5, unfamiliar: 5 } }
  const result = articleDistribution(group, [...rows, ...extra], paired)
  expect(result).toMatchObject({ total: 25, answered: 20, counts: { skip: 5 }, brand: paired })
  for (const choice of brandOnly) expect(result?.counts).not.toHaveProperty(choice)
  // Neither those ten rows nor the paired brand can replace a withdrawn answer.
  const withdrawal = { ...rows[0], revision: 2, choices: null }
  expect(articleDistribution(group, [...rows, ...extra, withdrawal], paired)).toBeNull()
})
