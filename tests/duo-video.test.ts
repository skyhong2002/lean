import { expect, it } from 'vitest'
import { videoReferences } from '../server/duoMedia.ts'

const ref = {
  youtubeId: 'UC' + 'a'.repeat(22),
  id: '23',
  title: '合成頻道',
  note: '僅供參考',
  referenceOnly: true,
}
it('accepts a local reference list without exporting other fields or requiring an observation id', () => {
  expect(videoReferences(undefined)).toEqual([])
  expect(videoReferences([{ ...ref, extra: 'fixture', articles: [{}] }])).toStrictEqual([ref])
  const direct = { youtubeId: ref.youtubeId, title: ref.title }
  expect(videoReferences([direct])).toStrictEqual([direct])
})
it('fails closed on unexpected shapes, URL components, ambiguous flags, or duplicate sources', () => {
  for (const input of [
    null,
    {},
    [null],
    [ref, ref],
    ...[
      { youtubeId: ref.youtubeId + '?q' },
      { youtubeId: '/redirect' },
      { title: '' },
      { id: '0' },
      { id: '23&fake' },
      { id: 23 },
      { note: {} },
      { referenceOnly: 'true' },
      { title: ['text'] },
    ].map((x) => [{ ...ref, ...x }]),
  ])
    expect(() => videoReferences(input)).toThrow()
})
