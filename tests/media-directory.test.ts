import { expect, it } from 'vitest'
import { directory } from '../server/media'
import { ALL_MEDIA } from '../src/catalog'

const now = Date.now()
const generatedAt = new Date(now).toISOString()
const totals = { last24h: 123, publishingMedia24h: 75 }
const media = ALL_MEDIA.map(({ id, name }) => ({
  media: id, title: name, last24h: 0, camp: 'unverified', labels: ['irrelevant'],
  icon: `https://tag.observe.tw/favicons/${id}.png?v=ab0123456789`,
}))

it('名冊順序獨立於上游排序，僅提供核對過的品牌與必要欄位', () => {
  const rows = [{ ...media[0], media: 'unknown' }, ...media].reverse()
  const feed = directory({ generatedAt, totals, media: rows }, now)
  expect(feed.media).toEqual(ALL_MEDIA.map(({ id, name }) => ({
    id, name, last24h: 0, version: 'ab0123456789',
  })))
})

it('略過缺名與重複品牌，圖示和篇數缺漏時其餘項目仍可用', () => {
  const rows = [media[1], media[1], { ...media[0], title: ' ' },
    { ...media[8], icon: 'https://invalid.example/', last24h: -1, title: ' 當期名稱 ' }]
  const feed = directory({ generatedAt, totals, media: rows }, now)
  expect(feed.media).toEqual([{ id: 'ftv', name: '當期名稱', version: null, last24h: null }])
})

it('來源資料失效或沒有任何可核對品牌時不提供替代清單', () => {
  expect(() => directory({ generatedAt, totals, media }, now + 300_001)).toThrow()
  expect(() => directory({ generatedAt, totals, media: [] }, now)).toThrow()
})
