import { describe, expect, it } from 'vitest'
import { currentMaterials, readable, type Material } from '../server/curation'

const item: Material = {
  id: 'a', version: 1, source: '甲報', url: 'https://news.example/a',
  excerpt: '測試段落', context: '公聽會後', publishedAt: 10, checkedAt: 20, status: 'active',
  period: { start: 10, end: 20 }, candidates: ['甲報', '乙報'],
  rationale: '記錄公聽會發言', duplicates: '轉載只留首發', gaps: '缺少居民意見', corrections: '尚無更正',
  license: { reference: 'test-license', approved: true, startsAt: 30, expiresAt: 40 },
}

describe('editorial review', () => {
  it('requires explicit rights for the excerpt and honors both license boundaries', () => {
    expect([29, 30, 39, 40].map(now => readable(item, now))).toEqual([false, true, true, false])
    for (const patch of [{ reference: ' ' }, { approved: false }, { expiresAt: Infinity }]) {
      expect(readable({ ...item, license: { ...item.license, ...patch } }, 30)).toBe(false)
    }
  })

  it('requires a documented selection and a completed source check within the timeline', () => {
    const invalid: Partial<Material>[] = [
      { candidates: ['乙報'] }, { rationale: '' }, { duplicates: ' ' }, { gaps: '' },
      { corrections: '' }, { context: '' }, { excerpt: '' }, { publishedAt: 9 },
      { publishedAt: 20 }, { checkedAt: 9 }, { checkedAt: 31 }, { checkedAt: NaN },
    ]
    for (const patch of invalid) expect(readable({ ...item, ...patch }, 30)).toBe(false)
    for (const url of ['https://', 'javascript:void(0)', 'https://editor@news.example/a', '/a']) {
      expect(readable({ ...item, url }, 30)).toBe(false)
    }
  })

  it('keeps the original revision for prior answers and selects only its replacement', () => {
    const next = { ...item, version: 2, corrections: '修正日期', excerpt: '修正版' }
    const history = [next, item]
    expect(currentMaterials(history, 30)).toEqual([next])
    expect(history.find(row => row.id === 'a' && row.version === 1)?.excerpt).toBe('測試段落')
  })

  it('never revives an older revision when a newer one is ineligible or ambiguous', () => {
    const next = { ...item, version: 2 }
    const other = { ...item, id: 'b' }
    const invalid: Material[][] = [
      [{ ...next, status: 'withdrawn' }], [{ ...next, status: 'unavailable' }],
      [{ ...next, status: 'replaced' }], [{ ...next, version: NaN }],
      [{ ...next, license: { ...item.license, expiresAt: 30 } }], [next, next],
      [next, item],
    ]
    for (const revisions of invalid) {
      const history = [item, ...revisions, other]
      expect(currentMaterials(history, 30)).toEqual([other])
      expect(currentMaterials(history.reverse(), 30)).toEqual([other])
    }
  })
})
