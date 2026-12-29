import { ALL_MEDIA } from '../src/catalog.ts'
import { observationPeriod, type Media } from '../src/model.ts'
import {
  civicHeadline,
  inScope,
  references,
  variedReports,
  within,
  type Article,
  type Bundle,
} from '../src/play/feeds.ts'
import { relatedReports, reportCandidates, reportQueries } from './reportMetadata.ts'

type Row = Partial<Bundle['rows'][number]>
const cache = new Map<string, { expires: number; value: Promise<Row> }>()
const requests: { time: number; custom: boolean }[] = []
const newest = (a: Article, b: Article) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)

// The public API allows 60 calls per minute, including other Lean features.
// Reserve the last 12 of our 48 calls for the lists themselves.
function takeRequest(custom: boolean, comparison = false) {
  const time = Date.now()
  while (requests.length && requests[0].time <= time - 60_000) requests.shift()
  if (requests.length >= (comparison ? 36 : 48)) return false
  if (custom && requests.filter((r) => r.custom).length >= 12) return false
  requests.push({ time, custom })
  return true
}

async function lookup(item: Media, keyword?: string): Promise<Row> {
  const signal = AbortSignal.timeout(2800)
  const now = Date.now()
  const period = observationPeriod(new Date(now))
  const current = (date: string) => Date.parse(date) <= now && within(date, period)
  const custom = keyword !== undefined
  const queries = custom ? [[keyword, 'reference'] as const] : Object.entries(reportQueries)
  for (const [index, [query, key]] of queries.entries()) {
    // The first request was reserved before admitting the cache entry.
    if (signal.aborted || (index > 0 && !takeRequest(custom))) return {}
    const group = await references(item.id, query, 20, signal)
    const eligible = group.articles
      .slice(0, 20)
      .filter(
        (a) => a.id && a.title.trim() && a.title.length <= 500 && current(a.publishedAt) && inScope(item, a),
      )
      .sort(newest)
      .filter(
        (a, i, all) =>
          all.findIndex((b) => a.id === b.id || a.url === b.url || a.title.trim() === b.title.trim()) === i,
      )
    group.articles = custom ? eligible.slice(0, 5) : reportCandidates(eligible, query)
    if (!custom && !group.articles.length) continue

    // Only fetch comparisons for the visible shortlist or the lead search hit.
    const ordered = group.articles.slice().sort(newest)
    const civic = query ? ordered.filter((a) => civicHeadline.test(a.title)) : []
    const visible = custom ? ordered.slice(0, 1) : variedReports(civic.length ? civic : ordered)
    await Promise.all(
      visible.map(async (a) => {
        if (signal.aborted || !takeRequest(custom, true)) return
        const matches = await relatedReports(item.id, a, signal)
        const distance = (date: string) => Math.abs(Date.parse(a.publishedAt) - Date.parse(date))
        const related = matches
          .filter((r) => current(r.publishedAt))
          .sort((l, r) => distance(l.publishedAt) - distance(r.publishedAt))
        if (related.length) a.related = related
      }),
    )
    return { [key]: group }
  }
  return {}
}

export async function liveCoverage(id: string, keyword?: string): Promise<Row> {
  const item = ALL_MEDIA.find((m) => m.id === id)
  if (!item || (keyword !== undefined && (keyword.length > 60 || /[\p{Cc}\p{Cf}]/u.test(keyword)))) return {}
  const q = keyword?.trim()
  const key = q === undefined ? id : id + ':' + q
  const now = Date.now()
  for (const [k, entry] of cache) if (entry.expires <= now) cache.delete(k)
  const cached = cache.get(key)
  if (cached) return cached.value
  if (!takeRequest(q !== undefined)) return {}
  // Share even in-flight requests and briefly back off on failures.
  const entry = { expires: now + 20_000, value: lookup(item, q).catch(() => ({})) }
  cache.set(key, entry)
  const row = await entry.value
  if (Object.keys(row).length) entry.expires = now + (q === undefined ? 300_000 : 60_000)
  return row
}
