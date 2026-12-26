import { describe, expect, it } from 'vitest'
import { support } from '../src/expressions/support.ts'

describe('personal stance on a media outlet', () => {
  it('scopes the question to the displayed period and distinguishes both ways to abstain', () => {
    expect(support.question).toContain('這段時間')
    expect(support.question).toContain('媒體')
    expect(support.description).toContain('不代表同意它的所有報導')
    expect(support.description).toContain('不代表支持特定政黨')
    expect(support.choices.map(choice => choice.label)).toEqual(['我支持', '我反對', '保留意見', '略過'])
  })

  it('exports only an explicit first-person stance on a named outlet', () => {
    expect(support.format(' 試刊 ', 'support')).toBe('我支持「試刊」')
    expect(support.format('試刊', 'oppose')).toBe('我反對「試刊」')
    expect(support.format(' ', 'support')).toBe('')
    for (const choice of ['reserve', 'skip', '', 'like', 'blue']) {
      expect(support.format('試刊', choice)).toBe('')
    }
  })
})
