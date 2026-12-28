// Local artwork cache only. No additions to the ballot or its ranking.
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { ALL_MEDIA } from '../src/catalog.ts'
import { posterDomain } from './posterSites.ts'
import type { Bundle } from '../src/play/feeds.ts'

const dir = 'private/logo-prefetch'
const filter = { topic: '新聞', exclude: '非台灣' }
const rankings = 'https://site.observe.tw/api/v1/rankings?' + new URLSearchParams(filter)
const directory = 'https://tag.observe.tw/api/v1/media-stats'
const size = 50
const catalog = new Map(ALL_MEDIA.map((item) => [posterDomain(item.url), item]))
type Site = { domain: string; name: string; rank: number; rankSource: string }
type Tag = { media: string; tagDomains: string[]; sourceKind: string; icon: string; title: string }
type Scope = {
  month: string
  topic: string
  exclude: string[]
  source: string | null
  sites: (Site & { topics: string[] })[]
}
type History = {
  total: number
  sites: Record<string, { name: string; topics: string[]; topicsByMonth?: Record<string, string[]> }>
  topicRanks: Record<string, Record<string, number>>
}

async function get(url: string) {
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Error('HTTP ' + response.status + ' ' + url)
  return response
}

// Public rankings returns only 30 entries. The documented history.topicRanks
// gives each matching outlet's rank in the full filtered topic, even in a
// search. Never derive 31–50 by re-sorting rounded visits or search results.
async function topSites() {
  const page: Scope = await (await get(rankings)).json()
  const { month } = page
  if (
    !/^20\d\d(0[1-9]|1[0-2])$/.test(month) ||
    page.topic !== filter.topic ||
    page.source !== null ||
    page.exclude.length !== 1 ||
    page.exclude[0] !== filter.exclude ||
    page.sites.length < 30
  )
    throw Error('網站雷達範圍不符。')
  const found = new Map<number, Site>()
  const seen = new Map<string, number>()
  function add(site: Site, topics: string[]) {
    const { name, rank, domain } = site
    if (
      !Number.isSafeInteger(rank) ||
      rank < 1 ||
      !name?.trim() ||
      !/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(domain) ||
      !topics.includes(filter.topic) ||
      topics.includes(filter.exclude)
    )
      throw Error('名次或範圍不符。')
    if ((found.has(rank) && found.get(rank)?.domain !== domain) || (seen.has(domain) && seen.get(domain) !== rank))
      throw Error('排行已變更，請重新查詢。')
    if (!found.has(rank)) found.set(rank, site)
    seen.set(domain, rank)
  }
  for (const [i, { rank, domain, name, topics }] of page.sites.slice(0, size).entries()) {
    if (rank !== i + 1) throw Error('網站雷達名次不連續。')
    add({ rank, domain, name, rankSource: rankings }, topics)
  }
  const baseline = 'https://site.observe.tw/api/v1/history?' + new URLSearchParams({ month, ...filter })
  const checks: string[] = []
  let total = 0
  for (const q of [
    '',
    '新聞',
    'news',
    '報',
    '電',
    '網',
    '放言',
    '媒',
    '台',
    '日',
    '時',
    '社',
    '視',
    '週',
    '地方',
    '臺',
    '生活',
  ]) {
    const url = baseline + (q ? '&' + new URLSearchParams({ q }) : '')
    await delay(450)
    const history: History = await (await get(url)).json()
    const ranks = history.topicRanks[month]
    if (!ranks || (!Object.keys(ranks).length && !q)) throw Error('網站雷達缺少指定月份的完整名次。')
    if (!q) {
      total = history.total
      if (
        !Number.isSafeInteger(total) ||
        total < size ||
        page.sites.slice(0, 30).some((s) => ranks[s.domain] !== s.rank)
      )
        throw Error('完整名次與網站雷達前 30 名不符。')
    }
    checks.push(url)
    for (const [domain, rank] of Object.entries(ranks)) {
      if (rank > size) continue
      const item = history.sites[domain]
      add({ domain, rank, name: item.name, rankSource: url }, item.topicsByMonth?.[month] ?? item.topics)
    }
    if (found.size === size) break
  }
  if (found.size !== size)
    throw Error(
      '尚缺網站雷達名次 ' +
        Array.from({ length: size }, (_, i) => i + 1)
          .filter((rank) => !found.has(rank))
          .join(','),
    )
  return { month, total, checks, top: [...found.values()].sort((a, b) => a.rank - b.rank) }
}
function digest(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}
function dimensions(data: Buffer) {
  if (
    data.length < 45 ||
    data.length > 262144 ||
    data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    data.toString('ascii', 12, 16) !== 'IHDR' ||
    data.toString('ascii', data.length - 8, data.length - 4) !== 'IEND'
  )
    throw Error('PNG 格式不符。')
  const width = data.readUInt32BE(16),
    height = data.readUInt32BE(20)
  if (width !== height || width < 32 || width > 1024) throw Error('圖示尺寸不符。')
  return { width, height }
}
async function download(url: string) {
  await delay(1050)
  const res = await get(url)
  if (res.headers.get('Content-Type')?.split(';')[0] !== 'image/png' || !res.body) throw Error('非 PNG。')
  const chunks: Uint8Array[] = []
  let length = 0
  const reader = res.body.getReader()
  while (true) {
    const { done, value: chunk } = await reader.read()
    if (done) break
    length += chunk.length
    if (length > 262144) {
      await reader.cancel()
      throw Error('圖示過大。')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// News98 has no 新文易數 entry. Its website favicon may be a generic
// hosting icon. Confirm the brand channel and website before using its avatar.
async function news98Image() {
  const channel = 'UCOc2A2GJ9-WhjZSUO3nVEgQ'
  const lookup = 'https://youtube.observe.tw/api/v1/channels?q=' + channel + '&limit=1'
  const row = (await (await get(lookup)).json())?.data?.rows?.[0]
  const revision = row?.avatar?.revision
  const path = '/media/channels/376/' + revision + '.png'
  if (
    row?.youtubeId !== channel ||
    row.id !== 376 ||
    row.title !== '九八新聞台' ||
    !/https?:\/\/www\.news98\.com\.tw(?:[\s/]|$)/.test(row.description) ||
    !/^[0-9a-f]{64}$/.test(revision) ||
    row.avatar.url !== path
  )
    throw Error('九八新聞台頻道識別不符。')
  return { url: 'https://youtube.observe.tw' + path, version: String(revision), lookup }
}

async function prefetch() {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const { month, total, checks, top } = await topSites()
  const tags: { media: Tag[]; generatedAt: string } = await (await get(directory)).json()
  if (!Array.isArray(tags.media) || !Number.isFinite(Date.parse(tags.generatedAt)))
    throw Error('新文易數清單不符。')
  const play: Bundle | undefined = await readFile('private/play-data.json', 'utf8').then(
    (raw) => JSON.parse(raw),
    () => undefined,
  )
  const usedIds = new Set<string>()
  const rows = []
  const missing = []
  const sites = [
    ...top,
    ...[...catalog].flatMap(([domain, m]) =>
      top.some((s) => s.domain === domain) ? [] : [{ domain, name: m.name, rank: null, rankSource: null }],
    ),
  ]
  for (const site of sites) {
    const { domain } = site
    const known = catalog.get(domain)
    const aliases = domain === 'nextapple.com' ? ['news.nextapple.com', 'tw.nextapple.com'] : [domain]
    const matches = tags.media.filter(
      (t) => t.sourceKind === 'publisher' && aliases.some((a) => t.tagDomains?.includes(a)),
    )
    try {
      const tag = matches[0]
      const fallback = domain === 'news98.com.tw' && !matches.length
      if (
        !fallback &&
        (matches.length !== 1 ||
          (known && known.id !== tag.media) ||
          tags.media.filter((t) => t.media === tag.media).length !== 1)
      )
        throw Error('無唯一對應。')
      const id = fallback ? 'news98' : tag.media
      if (!/^[a-z0-9_-]{1,64}$/.test(id) || usedIds.has(id)) throw Error('無效或重複的媒體代碼。')
      const avatar = fallback ? await news98Image() : null
      const url = avatar?.url ?? tag.icon
      const prefix = 'https://tag.observe.tw/favicons/' + id + '.png?v='
      const version = avatar?.version ?? (url?.startsWith(prefix) ? url.slice(prefix.length) : '')
      if (!fallback && !/^[0-9a-f]{12}$/.test(version)) throw Error('圖示來源或版本不符。')
      const file = id + '.png'
      const path = dir + '/' + file
      let data = await readFile(path).catch(() => undefined)
      if (!data || !digest(data).startsWith(version)) {
        const icon = play?.rows.find((r) => r.id === id)?.icon
        if (icon?.startsWith('data:image/png;base64,')) data = Buffer.from(icon.split(',')[1], 'base64')
      }
      // The existing Lean public PNG endpoint proxies 新文易數 icons. Always
      // verify the bytes against the version announced by 新文易數.
      const imageSource = fallback ? url : 'https://lean.comeout.tw/media/' + id + '.png'
      if (!data || !digest(data).startsWith(version)) data = await download(imageSource)
      const sha256 = digest(data)
      if (!sha256.startsWith(version)) throw Error('圖示版本不符。')
      const dimensionsFound = dimensions(data)
      await writeFile(path, data, { mode: 0o600 })
      usedIds.add(id)
      rows.push({
        ...site,
        id,
        leanId: known?.id ?? null,
        tagId: tag?.media ?? null,
        tagDomain: tag?.tagDomains.find((d) => aliases.includes(d)) ?? null,
        file,
        ...dimensionsFound,
        url,
        imageSource,
        ...(avatar && { channelLookup: avatar.lookup }),
        sha256,
      })
    } catch (error) {
      missing.push({ ...site, reason: error instanceof Error ? error.message : '無法抓取' })
    }
  }
  const manifest = {
    month,
    ...filter,
    total,
    rankings,
    checks,
    directory,
    tagGeneratedAt: tags.generatedAt,
    fetchedAt: new Date().toISOString(),
    rows,
    missing,
  }
  const temp = dir + '/manifest.' + process.pid + '.tmp'
  await writeFile(temp, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
  await rename(temp, dir + '/manifest.json')
  console.log(
    month,
    '前 50 名',
    rows.filter((s) => s.rank).length,
    '目錄',
    rows.filter((s) => s.leanId).length,
    '合計',
    rows.length,
    '缺漏',
    missing,
  )
  if (missing.length) process.exitCode = 1
}
if (import.meta.main) await prefetch()
