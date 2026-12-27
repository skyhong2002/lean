import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { loadRanking, type Ranking } from './ranking.ts'
import { matchSources } from './roster.ts'
import { rankedChannels } from '../src/insights/rankedChannels.ts'
import { ALL_MEDIA } from '../src/catalog.ts'

type Entry = { media: string; tagDomains?: string[]; sourceKind?: string; status?: string; title: string; icon: string; last24h:number }
type Stats = {
  generatedAt: string
  totals: { last24h: number; publishingMedia24h: number }
  media: Entry[]
}

function iconVersion(row: Entry) {
  const path = 'https://tag.observe.tw/favicons/' + row.media + '.png?v='
  const version = typeof row.icon === 'string' && row.icon.startsWith(path) ? row.icon.slice(path.length) : ''
  return /^[0-9a-f]{12}$/.test(version) ? version : null
}

// Only expose the public fields needed by Lean. In particular, never forward
// political classifications, user headers, or arbitrary URLs.
export function directory(source: Stats, now = Date.now(), ranking?: Ranking) {
  if (typeof source.generatedAt !== 'string') throw Error('Invalid timestamp')
  const age = now - Date.parse(source.generatedAt)
  const { last24h, publishingMedia24h } = source.totals
  if (!Number.isFinite(age) || age > 300_000 || age < -30_000 ||
    ![last24h,publishingMedia24h].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Invalid media statistics')
  // A missing or ambiguous publisher must not hide the other publications.
  const rows = new Map<string, Entry | null>()
  for (const row of source.media) {
    if (typeof row?.media === 'string') rows.set(row.media, rows.has(row.media) ? null : row)
  }
  const roster = ranking && matchSources(ranking,source.media)
  const ids = roster ? roster.sites.flatMap(site => site.tagId ? [site.tagId] : []) : ALL_MEDIA.map(item => item.id)
  const media = ids.flatMap(id => {
    const row = rows.get(id)
    if (!row || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 60) return []
    const last24h = !['failing','disabled'].includes(row.status ?? '') && Number.isSafeInteger(row.last24h) && row.last24h >= 0 ? row.last24h : null
    return [{ id, name: row.title.trim(), last24h, version: iconVersion(row) }]
  })
  if (!media.length) throw Error('No matching media')
  return {ranking:roster, generatedAt:source.generatedAt, fetchedAt:new Date(now).toISOString(), last24h, publishingMedia24h, media}
}

export function loadDirectory(origin: string) {
  const getRanking = loadRanking()
  let pending: Promise<Stats> | undefined
  let expires = 0
  async function read(signal: AbortSignal): Promise<Stats> {
    const res = await fetch(new URL('/api/v1/media-stats',origin), {signal, redirect: 'error'})
    if (!res.ok) throw Error('Media source unavailable')
    return res.json()
  }
  async function getStats() {
    const signal = AbortSignal.timeout(5000)
    let stats = await read(signal)
    // The first read after an idle period triggers a background refresh at tag.
    if (Date.now() - Date.parse(stats.generatedAt) >= 300_000) {
      await delay(1400)
      stats = await read(signal)
    }
    return stats
  }
  function stats() {
    if (!pending || Date.now() >= expires) {
      expires = Date.now() + 5000
      pending = getStats()
    }
    return pending
  }
  async function readDirectory(fullCatalog = false) {
    const [source, ranking] = await Promise.all([stats(),fullCatalog ? undefined : getRanking()])
    return directory(source,Date.now(),ranking)
  }
  async function image(id: string, version: string | null) {
    if (!/^[a-z0-9_-]{1,64}$/.test(id)) return
    if (version !== null) {
      if (!ALL_MEDIA.some(m => m.id === id) || !/^[0-9a-f]{12}$/.test(version)) return
    } else {
      // Live news includes publishers outside the ballot. Only fetch a known
      // PNG from the fixed upstream and verify its digest before serving it.
      const source = await stats().catch(() => undefined)
      if (!source || !Array.isArray(source.media)) return
      const age = Date.now() - Date.parse(source.generatedAt)
      if (!(age >= -30_000 && age <= 300_000)) return
      const rows = source.media.filter(row => row?.media === id)
      if (rows.length !== 1) return
      version = iconVersion(rows[0])
      if (!version) return
    }
    return mediaImage(id, origin, version)
  }
  return { readDirectory, image }
}

const icons = new Map<string, { data: Buffer; version: string }>()
const inflight = new Map<string, Promise<Buffer | undefined>>()

async function mediaImage(id: string, origin: string, version: string) {
  const key = origin + '/' + id
  const cached = icons.get(key)
  if (cached && version === cached.version) return cached.data
  let job = inflight.get(key)
  if (!job) {
    job = fetchImage(new URL('/favicons/' + id + '.png', origin)).finally(() => inflight.delete(key))
    inflight.set(key, job)
  }
  const data = await job
  if (!data) return
  const actual = createHash('sha256').update(data).digest('hex').slice(0,12)
  if (actual !== version) return
  icons.set(key, { data, version: actual })
  return data
}

// Channel avatars have their own identity, even for channels of the same brand.
const youtubeIds = new Map(Object.values(rankedChannels).flat().map(c => [c.id, c.youtubeId]))
const youtubeOrigin = 'https://youtube.observe.tw'

async function fetchAvatar(id: string, youtubeId: string) {
  try {
    const lookup = new URL('/api/v1/channels', youtubeOrigin)
    lookup.searchParams.set('q', youtubeId)
    lookup.searchParams.set('limit', '1')
    const response = await fetch(lookup, { redirect: 'error', signal: AbortSignal.timeout(3500) })
    if (!response.ok) return
    const row = (await response.json())?.data?.rows?.[0]
    if (row?.id !== Number(id) || row.youtubeId !== youtubeId) return
    const revision = row.avatar?.revision
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) return
    const path = '/media/channels/' + id + '/' + revision + '.png'
    if (row.avatar.url !== path) return
    const data = await fetchImage(new URL(path, youtubeOrigin))
    if (data && createHash('sha256').update(data).digest('hex') === revision) return data
  } catch { return }
}

export function channelAvatars() {
  const cache = new Map<string, { expires: number; image: Promise<Buffer | undefined> }>()
  // A single table can request every channel at once. Limit concurrent lookups
  // across all visitors, including the PNG download for each matched channel.
  let active = 0
  const waiting: Array<() => void> = []
  async function load(id: string, youtubeId: string) {
    if (active < 4) active++
    else await new Promise<void>(resolve => waiting.push(resolve))
    try {
      return await fetchAvatar(id, youtubeId)
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
  return (id: string) => {
    const youtubeId = youtubeIds.get(id)
    if (!youtubeId) return
    const cached = cache.get(id)
    if (cached && cached.expires > Date.now()) return cached.image
    const entry = { expires: Date.now() + 3600000, image: load(id, youtubeId) }
    cache.set(id, entry)
    // Share concurrent requests and retry missing images sooner.
    entry.image.then(image => { if (!image) entry.expires = Date.now() + 60000 })
    return entry.image
  }
}

async function fetchImage(url: URL) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500), redirect: 'error',
    })
    if (!res.ok || res.headers.get('content-type')?.split(';')[0] !== 'image/png' || !res.body) return
    const chunks: Uint8Array[] = []
    let size = 0
    const reader = res.body.getReader()
    while (true) {
      const {done, value: piece} = await reader.read()
      if (done) break
      size += piece.length
      if (size > 262144) { await reader.cancel(); return }
      chunks.push(piece)
    }
    const data = Buffer.concat(chunks)
    if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return data
  } catch { return }
}
