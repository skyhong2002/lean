import { describe, expect, it } from 'vitest'
import { ALL_MEDIA } from '../src/catalog'
import { nextRound, outletRound } from '../src/play/outletRound'

const roster = ALL_MEDIA.map(({ id }) => id)

describe('短回合', () => {
  it('依即時名單的順序選前五家，名單不足五家就全部使用', () => {
    const reversed = [...roster].reverse()
    expect(outletRound(reversed)).toEqual(reversed.slice(0, 5))
    expect(outletRound(roster.slice(0, 3))).toEqual(roster.slice(0, 3))
    expect(outletRound([])).toEqual([])
  })

  it('從指定媒體開始，不限前五家，不重複，也不納入失效項目', () => {
    expect(outletRound(roster, roster.at(-1))).toEqual([roster.at(-1), ...roster.slice(0, 4)])
    expect(outletRound(roster, roster[2])).toEqual([roster[2], roster[0], roster[1], roster[3], roster[4]])
    expect(outletRound(roster, 'missing')).toEqual(roster.slice(0, 5))
    expect(outletRound(roster, undefined, ['missing'])).toEqual(roster.slice(0, 5))
  })

  it('自選順序與家數由玩家決定，單家可玩，也可超過五家', () => {
    const picked = roster.slice(5, 14).reverse()
    expect(outletRound(roster, undefined, [roster[9]])).toEqual([roster[9]])
    expect(outletRound(roster, undefined, [...picked, 'missing', ...picked])).toEqual(picked)
    expect(outletRound(roster, roster[4], picked)).toEqual([roster[4], ...picked])
  })

  it('下一輪略過這種玩法已處理的項目，可以在尾輪自然結束', () => {
    const seen = new Set([roster[0], roster[2], roster[4]])
    expect(nextRound(roster, (id) => seen.has(id))).toEqual([roster[1], roster[3], ...roster.slice(5, 8)])
    expect(nextRound(roster, (id) => id !== roster.at(-1))).toEqual(roster.slice(-1))
    expect(nextRound(roster, () => true)).toEqual([])
    expect(nextRound(roster, () => false)).toEqual(roster.slice(0, 5))
  })
})
