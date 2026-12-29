// Run once daily with LEAN_TRAFFIC_FILE set to the same path as the API.
// No poster build, private source data or user requests are needed.
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { ALL_MEDIA } from '../src/catalog.ts'
import type { SiteValue, Traffic } from '../src/play/posterTraffic.ts'
import type { directory } from './media.ts'
import { posterChannels } from './playChannels.ts'
import { posterDomain, siteEstimate } from './posterSites.ts'
import { monthBounds, youtubeSnapshot } from './posterYoutube.ts'

const domains = new Map(ALL_MEDIA.map(({ id, url }) => [id, posterDomain(url)]))
const channels = posterChannels([...domains.keys()])

// Whitelist the public fields on both write and read. Only the client knows
// which outlets are selected, so it computes both denominators from these rows.
function checkedTraffic({ sites, youtube }: Traffic): Required<Traffic> {
  if (!sites || !youtube || typeof sites.period !== 'string' || sites.period !== youtube.period)
    throw Error('流量月份不符。')
  const month = sites.period.replace('.', '')
  const { period } = monthBounds(month)
  if (period !== sites.period) throw Error('流量月份格式不符。')
  for (const { fetchedAt, rows } of [sites, youtube]) {
    const time = Date.parse(fetchedAt)
    if (
      !Number.isFinite(time) ||
      time > Date.now() ||
      new Date(time).toISOString() !== fetchedAt ||
      !rows ||
      typeof rows !== 'object' ||
      Array.isArray(rows)
    )
      throw Error('流量快照格式不符。')
    monthBounds(month, time)
  }
  const result: Required<Traffic> = {
    sites: { period, fetchedAt: sites.fetchedAt, rows: {} },
    youtube: { period, fetchedAt: youtube.fetchedAt, rows: {} },
  }
  for (const [id, { domain, visits }] of Object.entries(sites.rows)) {
    if (
      typeof domain !== 'string' ||
      domains.get(id) !== domain ||
      typeof visits !== 'number' ||
      !Number.isFinite(visits) ||
      visits <= 0 ||
      visits > Number.MAX_SAFE_INTEGER
    )
      throw Error('網站流量資料不符。')
    result.sites.rows[id] = { domain, visits }
  }
  for (const [id, { views, used, total }] of Object.entries(youtube.rows)) {
    if (
      !domains.has(id) ||
      !Number.isSafeInteger(total) ||
      total !== channels[id]?.filter((c) => 'id' in c).length ||
      !Number.isSafeInteger(used) ||
      used < 0 ||
      used > total ||
      (used === 0 ? views !== null : !Number.isSafeInteger(views))
    )
      throw Error('影片流量資料不符。')
    result.youtube.rows[id] = { views, used, total }
  }
  if (!Object.keys(result.sites.rows).length || !Object.values(result.youtube.rows).some((r) => r.used))
    throw Error('缺少網站或影片流量。')
  return result
}

export async function readTraffic(path: string) {
  return checkedTraffic(JSON.parse(await readFile(path, 'utf8')))
}

type Request = (url: URL, options: RequestInit) => Promise<Response>
type Directory = ReturnType<typeof directory>
type Rankings = Parameters<typeof siteEstimate>[2]

export async function refreshTraffic(
  path: string,
  request: Request = fetch,
  wait: (ms: number) => Promise<void> = delay,
) {
  async function get(url: URL, params?: Record<string, string>) {
    if (params) url.search = new URLSearchParams(params).toString()
    const response = await request(url, {
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      credentials: 'omit',
    })
    if (!response.ok) throw Error(url.hostname + ' HTTP ' + response.status)
    return response.json()
  }

  const [live, catalog]: Directory[] = await Promise.all([
    get(new URL('https://lean.comeout.tw/api/media')),
    get(new URL('https://lean.comeout.tw/api/media/catalog')),
  ])
  const ranking = live.ranking
  const ids = new Set(catalog.media.map((row) => row.id))
  if (
    !ranking ||
    ranking.sites.length !== 30 ||
    catalog.media.length !== domains.size ||
    [...domains.keys()].some((id) => !ids.has(id))
  )
    throw Error('請核對本期排行及完整目錄。')
  const { month } = ranking
  if (typeof month !== 'string') throw Error('缺少本期月份。')
  const { period } = monthBounds(month)
  const ranked = ranking.sites.flatMap(({ tagId, domain }) => {
    if (tagId === null) return []
    if (!ids.has(tagId) || domains.get(tagId) !== domain) throw Error('排行網域不符。')
    return [tagId]
  })
  if (!ranked.length || new Set(ranked).size !== ranked.length) throw Error('排行媒體不符。')

  async function radar(params: Record<string, string>): Promise<Rankings> {
    const data = await get(new URL('https://site.observe.tw/api/v1/rankings'), params)
    if (data.month !== month || !Array.isArray(data.sites)) throw Error('網站雷達月份或格式不符。')
    return data
  }
  const top = await radar({ topic: '新聞', exclude: '非台灣' })
  if (ranking.sites.some((site, i) => site.domain !== top.sites[i]?.domain))
    throw Error('網站雷達與媒體排行不符。')
  const rows: Record<string, SiteValue> = {}
  for (const [id, domain] of domains) {
    let response = top
    if (!top.sites.some((site) => site.domain === domain)) {
      await wait(450)
      response = await radar({ q: domain, month })
    }
    const { visits } = siteEstimate(domain, month, response)
    if (visits !== null) rows[id] = { domain, visits }
  }
  if (!Object.keys(rows).length) throw Error('沒有可用的網站流量。')
  const sites = { period, fetchedAt: new Date().toISOString(), rows }
  let next = 0
  const youtube = await youtubeSnapshot(month, posterChannels(ranked), async (channel, { from, to }) => {
    await wait(Math.max(0, next - Date.now()))
    next = Date.now() + 1100 // Anonymous quota is 60 requests per minute.
    const url = new URL('https://youtube.observe.tw/api/v1/channels/' + channel.id + '/trends')
    const data = await get(url, { mode: 'observed', from, to, limit: '40' })
    if (
      !Array.isArray(data?.data?.rows) ||
      data.meta?.timezone !== 'Asia/Taipei' ||
      data.meta.coverage?.channelId !== Number(channel.id)
    )
      throw Error('有影回應格式或頻道不符。')
    return data
  })
  const result = checkedTraffic({ sites, youtube })
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = path + '.' + randomUUID()
  try {
    await writeFile(temp, JSON.stringify(result), { flag: 'wx', mode: 0o600, flush: true })
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
  return result
}

if (import.meta.main) {
  const path = process.env.LEAN_TRAFFIC_FILE
  if (!path) throw Error('請設定 LEAN_TRAFFIC_FILE。')
  const { sites, youtube } = await refreshTraffic(path)
  console.log(
    sites.period,
    '網站',
    Object.keys(sites.rows).length,
    '頻道',
    Object.values(youtube.rows).reduce((n, r) => n + r.used, 0),
  )
}
