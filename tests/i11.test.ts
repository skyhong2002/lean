import { describe, expect, it } from 'vitest'
import { person } from '../src/expressions/person'

describe('媒體對公眾人物的報導', () => {
  it('說明觀察對象、期間與個人感受的範圍', () => {
    expect(person.targetLabel).toContain('公眾人物')
    expect(person.question).toContain('這段期間')
    expect(person.description).toContain('不代表你是否支持')
    expect(person.description).toContain('自動分析')
  })

  it.each([
    ['favorable', '較支持'],
    ['critical', '較常批評'],
    ['mixed', '有支持也有批評'],
    ['unmentioned', '未提及'],
    ['unknown', '無法判斷'],
  ])('保留讀者對特定媒體與人物的觀察（%s）', (id, observation) => {
    expect(person.choices.find(choice => choice.id === id)?.label).toContain(observation)
    const text = person.format(' 甲報 ', id, ' 乙先生 ')
    expect(text).toContain('「甲報」')
    expect(text).toContain('「乙先生」')
    expect(text).toContain(observation)
    expect(text).toContain('我')
    expect(text).not.toMatch(/我(支持|批評)/)
  })

  it('略過、缺少媒體或人物及其他題目的回答都不產生觀察', () => {
    expect(person.format('甲報', '', '乙先生')).toBe('')
    expect(person.format('  ', 'mixed', '乙先生')).toBe('')
    expect(person.format('甲報', 'unknown')).toBe('')
    expect(person.format('甲報', 'favorable', '　')).toBe('')
    expect(person.format('甲報', 'support', '乙先生')).toBe('')
  })

  it('保留外文姓名的分隔，避免姓名換行被誤讀成其他回答', () => {
    expect(person.format('甲報', 'unknown', ' A\n B ')).toContain('「A B」')
  })
})
