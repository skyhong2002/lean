import { expect, it } from 'vitest'
import { recommend } from '../src/expressions/recommend.ts'

it('asks about recommending to friends separately from personal preferences', () => {
  expect(recommend.id).toBe('recommend')
  expect(recommend.question).toContain('推薦朋友')
  expect(recommend.description).toContain('不會影響你的喜好清單或對媒體的觀察')
})

it.each([
  ['yes', '推薦', '我推薦朋友看「試刊」。'],
  ['maybe', '視情況', '我會視情況決定是否推薦朋友看「試刊」。'],
  ['no', '不推薦', '我不推薦朋友看「試刊」。'],
  ['unsure', '無法回答', '我目前無法回答是否會推薦朋友看「試刊」。'],
])('keeps the meaning of %s when shared individually', (id, label, line) => {
  expect(recommend.choices).toContainEqual({ id, label })
  expect(recommend.format('試刊', id)).toBe(line)
})

it('omits incomplete answers and unrelated choices from exports', () => {
  expect(recommend.format('試刊', '')).toBe('')
  expect(recommend.format('試刊', 'blue')).toBe('')
  expect(recommend.format(' ', 'yes')).toBe('')
})
