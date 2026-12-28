// Local poster snapshots only. The public API's taiwanVisits is already in
// millions and rounded to two significant digits. Do not recompute it from
// separately rounded total visits and Taiwan shares, or import editorial tags.
import { readFile, rename, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { ALL_MEDIA } from '../src/catalog.ts'

const endpoint = 'https://site.observe.tw/api/v1/rankings'
// Same reviewed aliases as server/roster.ts. No other subdomain may silently
// inherit its parent company's traffic.
const aliases = new Map([
  ['news.ltn.com.tw', 'ltn.com.tw'],
  ['news.tvbs.com.tw', 'tvbs.com.tw'],
  ['news.ebc.net.tw', 'ebc.net.tw'],
  ['news.nextapple.com', 'nextapple.com'],
])

export function posterDomain(url: string) {
  const host = new URL(url).hostname.replace(/^www\./, '')
  return aliases.get(host) ?? host
}

type RadarRow = {
  domain: string
  taiwanVisits: number | null
  taiwanBasis: string | null
  taiwanCapped: boolean
  visitsSource: string
}
type ResponseData = { month: string; sites: RadarRow[] }
const sources = new Set(['similarweb', 'manual', 'community', 'sheet'])
const basis = new Set(['measured', 'manual', 'history', 'override'])

export function siteEstimate(domain: string, month: string, response: ResponseData) {
  const unavailable = { domain, visits: null }
  if (response.month !== month || !Array.isArray(response.sites)) return unavailable
  const matches = response.sites.filter((r) => r?.domain === domain)
  if (matches.length !== 1) return unavailable
  const { taiwanVisits, taiwanBasis, taiwanCapped, visitsSource } = matches[0]
  if (
    taiwanCapped !== false ||
    !taiwanBasis ||
    !basis.has(taiwanBasis) ||
    !sources.has(visitsSource) ||
    typeof taiwanVisits !== 'number' ||
    !Number.isFinite(taiwanVisits) ||
    taiwanVisits <= 0 ||
    taiwanVisits > Number.MAX_SAFE_INTEGER
  )
    return unavailable
  return { domain, visits: taiwanVisits, taiwanBasis, visitsSource }
}

async function get(params: Record<string, string>): Promise<ResponseData> {
  const url = new URL(endpoint)
  url.search = new URLSearchParams(params).toString()
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error', credentials: 'omit' })
  if (!res.ok) throw Error('網站雷達 HTTP ' + res.status)
  return res.json()
}

if (import.meta.main) {
  const { month } = JSON.parse(await readFile('private/play-data.json', 'utf8'))
  const top = await get({ topic: '新聞', exclude: '非台灣' })
  if (!/^20\d\d(0[1-9]|1[0-2])$/.test(top.month) || top.month !== month || top.sites.length < 30)
    throw Error('網站雷達當期與媒體目錄不符，請先更新名單。')
  const rows: Record<string, ReturnType<typeof siteEstimate>> = {}
  for (const item of ALL_MEDIA) {
    const domain = posterDomain(item.url)
    let lookup = top
    if (!top.sites.some((s) => s.domain === domain)) {
      // Same metric and month for individually named outlets outside the news
      // ranking, including specialist media with a different topic tag.
      await wait(450)
      lookup = await get({ q: domain, month })
    }
    rows[item.id] = siteEstimate(domain, month, lookup)
  }
  const used = Object.values(rows).filter((r) => r.visits !== null)
  if (!used.length) throw Error('沒有可用的網站流量。')
  const snapshot = {
    period: month.slice(0, 4) + '.' + month.slice(4),
    fetchedAt: new Date().toISOString(),
    source: endpoint,
    unit: 'million-taiwan-visits',
    rows,
  }
  const path = 'private/play-sites.json'
  const temp = path + '.' + process.pid
  await writeFile(temp, JSON.stringify(snapshot), { mode: 0o600, flag: 'wx' })
  await rename(temp, path)
  console.log(snapshot.period, used.length, '/', ALL_MEDIA.length)
}
