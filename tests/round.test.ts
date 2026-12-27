import { expect, it } from 'vitest'
import { readRound, roundHash } from '../src/round'
import { ALL_MEDIA } from '../src/catalog'

it('keeps only a valid card-sized roster in canonical order', () => {
  expect(roundHash(['musou','cna','i_meihua'])).toBe('#/contribute/cna,i_meihua,musou')
  expect(readRound('#/contribute/cna,i_meihua,musou')).toEqual(['cna','i_meihua','musou'])
  for (const value of ['', 'cna,cna', 'unknown', 'cna?answer=red', 'pts,', ALL_MEDIA.slice(0,9).map(m=>m.id).join(',')]) {
    expect(readRound('#/contribute/'+value)).toEqual([])
  }
})
