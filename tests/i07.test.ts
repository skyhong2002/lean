import { describe, expect, it } from 'vitest'
import { favorite } from '../src/expressions/favorite'

describe('閱讀偏好', () => {
  it('在總覽和每筆匯出都保留「我喜歡看」', () => {
    expect(favorite.title).toBe('我喜歡看')
    expect(favorite.choices).toEqual([{ id: 'like', label: favorite.title }])
    expect(favorite.format('甲報', 'like')).toBe('我喜歡看「甲報」')
  })

  it('未選、取消收藏或缺少媒體名稱時留白', () => {
    expect(favorite.format('甲報', '')).toBe('')
    expect(favorite.format('  ', 'like')).toBe('')
  })

  it.each(['recommend', 'support', 'blue'])('不把其他題的 %s 當成收藏', id => {
    expect(favorite.format('甲報', id)).toBe('')
  })
})
