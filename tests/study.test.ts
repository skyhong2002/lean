import { describe, expect, it } from 'vitest'
import { emptySheet, rotation, roundProgress, setMark, terms } from '../src/studyTasks'

describe('study counterbalancing', () => {
  const plans = [0, 1, 2, 3].map(rotation)

  it('crosses both lists with both starting orders without mixing question types', () => {
    for (const [a, b, c, d, e] of plans) {
      expect([a.mode, b.mode].sort()).toEqual(['multi', 'single'])
      expect([c.mode, d.mode].sort()).toEqual(['item', 'tier'])
      expect(e.mode).toBe('both')
      expect(new Set([...a.list, ...b.list]).size).toBe(8)
      expect(new Set([...c.list, ...d.list]).size).toBe(8)
      expect([a,b,c,d,e].every(r => r.list.length === 4)).toBe(true)
    }
    for (const mode of ['single', 'multi', 'item', 'tier']) {
      const combinations = plans.map(plan => {
        const i = plan.findIndex(r => r.mode === mode)
        return [i, plan[i].list[0].name].join('/')
      })
      expect(new Set(combinations).size).toBe(4)
    }
  })

  it('covers the same unnamed cases with a discussion prompt for each', () => {
    expect(new Set(terms.map(t => t.scene)).size).toBe(5)
    expect(terms.every(t => t.contrast.length > 0)).toBe(true)
  })
})

describe('trial marking', () => {
  it('counts changes, switches single answers and isolates fresh sessions', () => {
    let sheet = emptySheet(2)
    sheet = setMark(sheet, 0, 'tags', '支持方', 'single')
    sheet = setMark(sheet, 0, 'tags', '支持方', 'single')
    expect(sheet.revisions).toBe(0)
    sheet = setMark(sheet, 0, 'tags', '反對方', 'single')
    expect(sheet.marks[0].tags).toEqual(['反對方'])
    expect(sheet.revisions).toBe(1)
    expect(roundProgress(emptySheet(2), 'single')).toEqual({ complete: 0, total: 2, skips: 0 })
  })

  it('allows two perspectives but keeps skip and uncertain exclusive', () => {
    let sheet = emptySheet(1)
    sheet = setMark(sheet, 0, 'tags', '支持方', 'multi')
    sheet = setMark(sheet, 0, 'tags', '反對方', 'multi')
    expect(sheet.marks[0].tags).toEqual(['支持方', '反對方'])
    sheet = setMark(sheet, 0, 'tags', '難判斷', 'multi')
    expect(sheet.marks[0].tags).toEqual(['難判斷'])
    sheet = setMark(sheet, 0, 'tags', '略過', 'multi')
    expect(roundProgress(sheet, 'multi').skips).toBe(1)
    sheet = setMark(sheet, 0, 'tags', '支持方', 'multi')
    expect(sheet.marks[0].tags).toEqual(['支持方'])
    sheet = setMark(sheet, 0, 'tags', '支持方', 'multi')
    expect(roundProgress(sheet, 'multi').complete).toBe(0)
  })

  it('requires both dimensions in combined mode, counting each brief only once', () => {
    let sheet = setMark(emptySheet(1), 0, 'tags', '略過', 'both')
    expect(roundProgress(sheet, 'both').complete).toBe(0)
    sheet = setMark(sheet, 0, 'level', '略過', 'both')
    expect(roundProgress(sheet, 'both')).toEqual({ complete: 1, total: 1, skips: 1 })
    sheet = setMark(sheet, 0, 'level', '會推薦', 'both')
    expect(sheet.revisions).toBe(1)
    expect(sheet.marks[0]).toEqual({ tags: ['略過'], level: '會推薦' })
  })
})
