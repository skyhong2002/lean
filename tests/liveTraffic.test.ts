import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { readTraffic, refreshTraffic } from '../server/liveTraffic'
import { posterChannels } from '../server/playChannels'
import { posterDomain } from '../server/posterSites'
import { ALL_MEDIA } from '../src/catalog'

async function output() {
  const root = await mkdtemp(join(tmpdir(), 'lean-traffic-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  return { path: join(root, 'traffic.json'), root }
}

const month = '202402'
const sites = ALL_MEDIA.slice(0, 30).map(({ id, url }) => ({ tagId: id, domain: posterDomain(url) }))
const catalog = { media: ALL_MEDIA.map(({ id }) => ({ id })) }
const channels = posterChannels(sites.map((s) => s.tagId))
const tracked = Object.values(channels)
  .flat()
  .filter((c) => 'id' in c)
const noDelay = async () => {}
function sample(url: URL) {
  const { origin, pathname, searchParams } = url
  if (origin === 'https://lean.comeout.tw' && pathname === '/api/media/catalog') return catalog
  if (origin === 'https://lean.comeout.tw' && pathname === '/api/media') return { ranking: { month, sites } }
  if (origin === 'https://site.observe.tw' && pathname === '/api/v1/rankings') {
    const q = searchParams.get('q')
    if (q) expect(searchParams.get('month')).toBe(month)
    else {
      expect(searchParams.get('topic')).toBe('新聞')
      expect(searchParams.get('exclude')).toBe('非台灣')
    }
    return {
      month,
      sites: (q ? [{ domain: q }] : sites).map(({ domain }) => ({
        domain,
        taiwanVisits: 1.2,
        taiwanBasis: 'measured',
        taiwanCapped: domain === 'news.pts.org.tw',
        visitsSource: 'manual',
        visits: 200,
        group: 'excluded',
      })),
    }
  }
  expect(origin).toBe('https://youtube.observe.tw')
  expect(Object.fromEntries(searchParams)).toEqual({
    from: '2024-01-31',
    to: '2024-02-29',
    mode: 'observed',
    limit: '40',
  })
  const channel = tracked.find((c) => 'id' in c && pathname === '/api/v1/channels/' + c.id + '/trends')
  if (!channel || !('id' in channel)) throw Error('Unknown channel')
  return {
    meta: {
      timezone: 'Asia/Taipei',
      coverage: { channelId: Number(channel.id), channelTitle: channel.title },
    },
    data: {
      rows: [
        { date: '2024-01-31', views: 20 },
        { date: '2024-02-29', views: channel === channels.udn[1] ? null : 70, estimate: 123 },
      ],
    },
  }
}

it('builds a same-month snapshot from public sources, preserving genuine gaps and partial observations', async () => {
  const { path, root } = await output()
  const seen = new Set<string>()
  const result = await refreshTraffic(
    path,
    async (url, options) => {
      expect(options).toMatchObject({ credentials: 'omit', redirect: 'error' })
      expect(seen.has(url.href)).toBe(false)
      seen.add(url.href)
      return Response.json(sample(url))
    },
    noDelay,
  )
  expect(seen.size).toBe(3 + ALL_MEDIA.length - sites.length + tracked.length)
  expect(await readdir(root)).toEqual(['traffic.json'])
  expect((await stat(path)).mode & 0o777).toBe(0o600)
  const text = await readFile(path, 'utf8')
  expect(JSON.parse(text)).toEqual(result)
  expect(text).not.toMatch(/excluded|manual|measured|mapping|estimate|coverage|channelTitle/)
  expect(await readTraffic(path)).toEqual(result)
  expect(result.sites.period).toBe('2024.02')
  expect(result.youtube.period).toBe('2024.02')
  expect(result.sites.rows.pts).toBeUndefined()
  expect(result.sites.rows.udn).toEqual({ domain: 'udn.com', visits: 1.2 })
  expect(result.sites.rows.yam).toEqual({ domain: 'n.yam.com', visits: 1.2 })
  expect(result.youtube.rows.udn).toEqual({ views: 50, used: 1, total: 2 })
})

it('leaves the old file untouched on failed, mismatched or malformed feeds', async () => {
  const { path, root } = await output()
  await writeFile(path, 'previous')
  for (const fail of ['catalog', 'month', 'site', 'youtube', 'http']) {
    await expect(
      refreshTraffic(
        path,
        async (url) => {
          if (fail === 'catalog' && url.pathname.endsWith('/catalog')) return Response.json({ media: [] })
          if (fail === 'month' && url.searchParams.has('q'))
            return Response.json({ month: '202401', sites: [] })
          if (fail === 'site' && url.hostname === 'site.observe.tw') return Response.json({ month, sites })
          if (url.hostname === 'youtube.observe.tw') {
            if (fail === 'http') return new Response(null, { status: 503 })
            if (fail === 'youtube') return Response.json({ data: { rows: [] } })
          }
          return Response.json(sample(url))
        },
        noDelay,
      ),
    ).rejects.toThrow()
    expect(await readFile(path, 'utf8')).toBe('previous')
    expect(await readdir(root)).toEqual(['traffic.json'])
  }
})

it('cleans up a staged file when the destination cannot be replaced', async () => {
  const { path, root } = await output()
  await mkdir(path)
  await expect(
    refreshTraffic(path, async (url) => Response.json(sample(url)), noDelay),
  ).rejects.toMatchObject({ syscall: 'rename' })
  expect(await readdir(root)).toEqual(['traffic.json'])
  expect((await stat(path)).isDirectory()).toBe(true)
})

it('revalidates disk data before serving it and strips unrelated fields', async () => {
  const { path } = await output()
  const stamp = { period: '2024.02', fetchedAt: '2024-03-01T00:00:00.000Z' }
  const site = { visits: 2, domain: 'udn.com' }
  const video = { views: -3, total: 2, used: 2 }
  const valid = {
    sites: { ...stamp, rows: { udn: site } },
    youtube: { ...stamp, rows: { udn: video } },
  }
  await writeFile(
    path,
    JSON.stringify({
      ...valid,
      private: true,
      sites: {
        ...stamp,
        private: true,
        rows: { udn: { ...site, private: true } },
      },
    }),
  )
  expect(await readTraffic(path)).toEqual(valid)
  for (const bad of [
    {},
    { ...valid, sites: { ...valid.sites, period: '2024.01' } },
    { ...valid, sites: { ...valid.sites, fetchedAt: '2024-02-15T00:00:00.000Z' } },
    ...[{ domain: 'other.com' }, { visits: 0 }, { visits: '1' }].map((change) => ({
      ...valid,
      sites: { ...stamp, rows: { udn: { ...site, ...change } } },
    })),
    ...[{ total: 4 }, { used: 3 }, { views: 1.2 }, { views: null }].map((change) => ({
      ...valid,
      youtube: { ...stamp, rows: { udn: { ...video, ...change } } },
    })),
  ]) {
    await writeFile(path, JSON.stringify(bad))
    await expect(readTraffic(path)).rejects.toThrow()
  }
})
