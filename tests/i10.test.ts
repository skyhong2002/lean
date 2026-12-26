import { expect, it } from 'vitest'
import { alignment } from '../src/expressions/alignment.ts'

it('keeps the four personal comparisons distinct when exporting', () => {
  expect(alignment.choices.map(({ id, label }) => [label, alignment.format(' 甲報 ', id)])).toEqual([
    ['接近', '就我讀到的報導來看，「甲報」呈現的觀點通常和我的看法接近。'],
    ['相左', '就我讀到的報導來看，「甲報」呈現的觀點通常和我的看法相左。'],
    ['視議題而定', '就我讀到的報導來看，「甲報」呈現的觀點是否和我的看法接近，視議題而定。'],
    ['難以比較', '我難以比較「甲報」報導中的觀點和自己的看法。'],
  ])
})

it('requires an explicit comparison and never infers one from other activities', () => {
  expect(alignment.targetLabel).toBeUndefined()
  for (const id of ['', 'like', 'yes', 'blue', 'skip']) {
    expect(alignment.format('甲報', id)).toBe('')
  }
  expect(alignment.format(' ', 'close')).toBe('')
})
