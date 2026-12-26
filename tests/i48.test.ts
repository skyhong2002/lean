import { expect, test } from 'vitest'
import { compareTone, type TonePair } from '../src/insights/toneStudy'

const pair: TonePair = {
  materialId: 'a', kind: 'description', approved: true, independent: true,
  humans: [{ reviewerId: 'r1', tone: 'neutral' }, { reviewerId: 'r2', tone: 'neutral' }],
  headline: { tone: 'unknown', seconds: 2 }, withContext: { tone: 'neutral', seconds: 6 },
}

test('同批材料分列未知、可評錯判與兩組耗時', () => {
  const result = compareTone([pair, {
    ...pair, materialId: 'b', kind: 'quotation',
    headline: { tone: 'negative', seconds: 4 }, withContext: { tone: 'positive', seconds: 7 },
  }])
  expect(result.overall).toMatchObject({
    total: 2, disagreements: 0, bothUnknown: 0,
    headline: { seconds: 6, unknownRate: 0.5, errors: 1, scored: 1, errorRate: 1 },
    withContext: { seconds: 13, unknownRate: 0, errors: 1, scored: 2, errorRate: 0.5 },
  })
  expect(result.byKind.map(row => [row.kind, row.headline.errorRate])).toEqual([
    ['description', null], ['quotation', 1],
  ])
})

test('人工歧異及一致未知分開列，兩者的明確分類都不能算對錯', () => {
  const [a, b] = pair.humans
  const result = compareTone([
    { ...pair, kind: 'irony', humans: [a, { ...b, tone: 'negative' }] },
    { ...pair, materialId: 'b', humans: [{ ...a, tone: 'unknown' }, { ...b, tone: 'unknown' }] },
  ])
  expect(result.overall).toMatchObject({
    disagreements: 1, disagreementRate: 0.5, bothUnknown: 1,
    headline: { unknown: 2, classifiedWithoutConsensus: 0 },
    withContext: { classifiedWithoutConsensus: 2, scored: 0, errorRate: null },
  })
  expect(JSON.stringify(result)).not.toContain('r1')
})

test('排除重複、未授權、非獨立與缺漏配對', () => {
  const result = compareTone([
    pair, { ...pair, materialId: ' a ' }, { ...pair, materialId: ' ' },
    { ...pair, materialId: 'b', approved: false }, { ...pair, materialId: 'c', independent: false },
    { ...pair, materialId: 'd', humans: [pair.humans[0], { reviewerId: ' r1 ', tone: 'positive' }] },
    { ...pair, materialId: 'e', withContext: { tone: 'neutral', seconds: NaN } },
    { ...pair, materialId: 'f', headline: null } as unknown as TonePair,
  ])
  expect(result).toMatchObject({ overall: null, byKind: [], omitted: 8 })
  expect(result.message).toContain('沒有')
})
