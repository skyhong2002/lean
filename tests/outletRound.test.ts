import { describe, expect, it } from 'vitest'
import { ALL_MEDIA } from '../src/catalog'
import { playInvite, roundInvite } from '../src/play/roundInvite'
import { nextRound, outletRound, surveyRound } from '../src/play/outletRound'

const roster = ALL_MEDIA.map(({ id }) => id)

describe('正常新聞調查與網站雷達新聞前 30 名的交集', () => {
  // 2026-11, ranking order from /api/play. Only publisher identity is compared.
  const ranked =
    'yahoo setn udn ettoday ltn nownews tvbs chinatimes mirror storm ebc today_line_me cna nextapple ftv worldjournal ctitv ftnn newtalk mirrordaily taisounds pts ctwant upmedia tnl mnews rti cts epochtimes yam'.split(
      ' ',
    )
  const expected =
    'setn udn ettoday ltn nownews tvbs chinatimes storm ebc cna ftv worldjournal ctitv newtalk pts upmedia tnl mnews cts epochtimes'.split(
      ' ',
    )

  it('依流量排序，含國外中文媒體；鏡新聞不併入鏡週刊、鏡報', () => {
    expect(surveyRound([...roster].reverse(), ranked)).toEqual(expected)
    expect(surveyRound(roster, [...ranked, 'ttv', 'people', 'eracom'])).toEqual(expected)
  })

  it('排行變動時重新計算，缺漏、重複與失效代碼不遞補', () => {
    expect(surveyRound(roster, ['eracom', 'ttv', 'people', 'people', 'missing', 'rti'])).toEqual([
      'eracom',
      'ttv',
      'people',
    ])
    expect(surveyRound(['cna', 'mirror', 'udn'], ranked)).toEqual(['udn', 'cna'])
    expect(surveyRound(roster, [])).toEqual([])
    expect(surveyRound(roster, ['yahoo', 'mirror'])).toEqual([])
  })

  it('指定起始媒體只移動順序，舊邀請、自選和單家可用完整目錄', () => {
    expect(outletRound(roster, 'cna', expected)).toEqual(['cna', ...expected.filter((id) => id !== 'cna')])
    expect(outletRound(roster, undefined, ['yahoo'])).toEqual(['yahoo'])
    expect(outletRound(roster, undefined, ['missing', 'mirror', 'mirror', 'udn'])).toEqual(['mirror', 'udn'])
    expect(outletRound(roster, undefined, roster)).toEqual(roster)
  })

  it('補玩只提供同一組精選中尚未處理的媒體', () => {
    expect(nextRound(expected, (id) => id === 'setn')).toEqual(expected.slice(1))
    expect(nextRound(expected, () => true)).toEqual([])
  })
})

describe('圖卡的同題連結', () => {
  it('只分享玩法和名單，排列與作答順序無關，且可邀請全部媒體', () => {
    for (const tier of [true, false]) {
      const address = new URL(roundInvite([...roster].reverse(), tier))
      expect(address.href).toEqual(roundInvite(roster, tier))
      expect(address.href).toBe(
        'https://lean.comeout.tw/#/play/' + (tier ? 'tier/' : 'scale/') + roster.join(','),
      )
      expect(playInvite(address.hash)).toEqual({ tier, ids: roster })
    }
  })
  it('拒絕空名單、重複、未知 ID 與額外欄位，不偷偷改名單', () => {
    for (const ids of [[], ['unknown'], ['udn', 'udn']]) expect(() => roundInvite(ids)).toThrow()
    for (const part of [
      'tier/',
      'tier/udn,',
      'tier/udn,udn',
      'scale/udn,unknown',
      'other/udn',
      'tier/udn?auto=1',
      'tier/udn,1',
    ]) {
      expect(playInvite('#/play/' + part)).toBeUndefined()
    }
  })
})
