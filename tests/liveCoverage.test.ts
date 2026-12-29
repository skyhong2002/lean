import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ALL_MEDIA } from '../src/catalog.ts'

const now = '2026-12-29T09:00:00.000Z'
const publishedAt = '2026-12-28T07:00:00.000Z'
const article = {
  id: 12,
  media: 'ltn',
  title: '立院將審議國安基金護盤案',
  url: 'https://news.ltn.com.tw/article',
  image: 'https://img.ltn.com.tw/image.jpg',
  datePending: false,
  publishedAt,
}
const peer = {
  media: 'udn',
  title: '國安基金護盤案明日審議',
  url: 'https://udn.com/article',
  publishedAt,
  sharedTags: ['立院', '國安基金'],
}
const related = (otherMedia: unknown[]) => Response.json({ articleId: article.id, otherMedia })
const feed = (...articles: unknown[]) => Response.json({ articles })

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(now)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('coalesces requests and only exposes scoped public metadata and corroborated peer headlines', async () => {
  const { liveCoverage } = await import('../server/liveCoverage.ts')
  const summary = '立院將在本週審議國安基金護盤案，各黨團都已經提出相關修正草案。'
  const fetch = vi.fn(async (url: string, _options: RequestInit) =>
    url.endsWith('/related')
      ? related([
          { ...peer, media: 'unknown' },
          { ...peer, media: 'ltn' },
          { ...peer, url: 'javascript:void(0)' },
          { ...peer, publishedAt: '2026-12-10T12:00:00Z' },
          { ...peer, sharedTags: ['國安基金'] },
          { ...peer, media: 'yahoo', url: 'https://tw.stock.yahoo.com/a' },
          { ...peer, title: '社論》國安基金護盤案' },
          { ...peer, camp: 'blue', description: 'private' },
          { ...peer, title: '國安基金護盤後續審議', url: 'https://udn.com/another' },
        ])
      : feed(
          null,
          { ...article, publishedAt: [publishedAt] },
          { ...article, media: 'pts' },
          { ...article, title: '自由廣場》立院審議國安基金護盤案' },
          { ...article, url: 'file:///tmp/a' },
          { ...article, id: '../content' },
          { ...article, id: 99, publishedAt: '2026-12-01T15:59:59Z' },
          { ...article, id: 98, publishedAt: '2026-12-29T10:00:00Z' },
          { ...article, summarySource: 'meta:description', summary, camp: 'green', content: 'private' },
          { ...article, id: 90 },
        ),
  )
  vi.stubGlobal('fetch', fetch)
  const [a, b] = await Promise.all([liveCoverage('ltn'), liveCoverage('ltn')])
  expect(a).toEqual(b)
  expect(await liveCoverage('ltn')).toEqual(a)
  const { media: _media, ...report } = article
  const { sharedTags, ...other } = peer
  expect(a).toEqual({
    legislature: {
      fetchedAt: now,
      articles: [{ ...report, summary, related: [{ ...other, shared: sharedTags }] }],
    },
  })
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    '/api/v1/articles',
    '/api/v1/articles/12/related',
  ])
  for (const [url, options] of fetch.mock.calls) {
    expect(new URL(url).origin).toBe('https://tag.observe.tw')
    expect(options).toMatchObject({ credentials: 'omit', redirect: 'error' })
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(options.signal).toBe(fetch.mock.calls[0][1].signal)
  }
  vi.setSystemTime(Date.parse(now) + 300_001)
  expect((await liveCoverage('ltn')).legislature?.fetchedAt).toBe(new Date().toISOString())
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('uses the first eligible preset, favors civic headlines and keeps reports if comparisons fail', async () => {
  const { liveCoverage } = await import('../server/liveCoverage.ts')
  const yahoo = { ...article, media: 'yahoo', url: 'https://tw.news.yahoo.com/a.html' }
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/related')) throw Error('offline')
    switch (new URL(url).searchParams.get('q')) {
      case '立院':
        return feed({ ...yahoo, url: 'https://tw.stock.yahoo.com/a' })
      case '立委':
        return feed({ ...yahoo, tags: ['娛樂'] })
      default:
        return feed(
          { ...yahoo, id: 99, title: '本週氣象預報', url: 'https://tw.news.yahoo.com/b.html' },
          yahoo,
        )
    }
  })
  vi.stubGlobal('fetch', fetch)
  const { politics } = await liveCoverage('yahoo')
  expect(politics?.articles.map((a) => a.id)).toEqual([12, 99])
  expect(politics?.articles[0].credit).toBeUndefined()
  expect(politics?.articles[0].related).toBeUndefined()
  const queries = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('q'))
  expect(queries).toEqual(['立院', '立委', '政治', null])
})

it('keeps explicit searches separate from presets and encodes input as a single keyword', async () => {
  const { liveCoverage } = await import('../server/liveCoverage.ts')
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/related')) return Response.json({ articleId: 13, otherMedia: [peer] })
    return new URL(url).searchParams.has('q')
      ? feed({ ...article, tags: ['娛樂'], image: 'data:image/png;base64,x', summarySource: 'body', summary: 'text' })
      : feed()
  })
  vi.stubGlobal('fetch', fetch)
  for (const id of ['constructor', 'unknown', 'ltn&media=udn']) expect(await liveCoverage(id)).toEqual({})
  for (const q of ['a\nb', '字'.repeat(61)]) expect(await liveCoverage('ltn', q)).toEqual({})
  expect(fetch).not.toHaveBeenCalled()
  const q = '電影&media=pts'
  const { reference } = await liveCoverage('ltn', q)
  const { media: _media, image: _image, ...report } = article
  expect(reference?.articles).toEqual([{ ...report, entertainment: true }])
  const query = new URL(fetch.mock.calls[0][0]).searchParams
  expect(query.getAll('media')).toEqual(['ltn'])
  expect(query.get('q')).toBe(q)
  expect(await liveCoverage('ltn', '')).toEqual({ reference: { articles: [], fetchedAt: now } })
  expect(new URL(fetch.mock.calls[2][0]).searchParams.has('q')).toBe(false)
})

it('limits custom and total upstream requests, backs off on errors and recovers', async () => {
  const { liveCoverage } = await import('../server/liveCoverage.ts')
  const fetch = vi.fn(async () => new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  await Promise.all(Array.from({ length: 100 }, (_, i) => liveCoverage('ltn', String(i))))
  expect(fetch).toHaveBeenCalledTimes(12)
  expect(await liveCoverage('ltn')).toEqual({})
  expect(await liveCoverage('ltn')).toEqual({})
  expect(fetch).toHaveBeenCalledTimes(13)
  await Promise.all(ALL_MEDIA.map(({ id }) => liveCoverage(id)))
  expect(fetch).toHaveBeenCalledTimes(48)
  vi.setSystemTime(Date.parse(now) + 60_001)
  fetch.mockResolvedValueOnce(feed(article))
  expect((await liveCoverage('ltn')).legislature?.articles[0].title).toBe(article.title)
})
