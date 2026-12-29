import type { ScaleEntry } from './scalePoster'
import { labels } from './scale'

// Preserve the short centre caption in the exported artwork.
export const trafficBands = labels.map((label, i) => (i === 2 ? '多元' : label))

export type SiteValue = { visits: number | null; domain: string }
export type VideoValue = { views: number | null; used: number; total: number }
type Snapshot<T> = { period: string; fetchedAt: string; rows: Record<string, T> }
export type Traffic = { sites?: Snapshot<SiteValue>; youtube?: Snapshot<VideoValue> }
const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

// The two denominators are independent and always restricted to the visible selection.
export function spectrum(rows: ScaleEntry[], traffic: Traffic = {}) {
  const entries = [...new Map(rows.map((r) => [r.id, r])).values()]
  const domains = new Set(
    entries.flatMap(({ id }) => {
      const site = traffic.sites?.rows[id]
      return valid(site?.visits) && site?.domain ? [site.domain] : []
    }),
  )
  const counted = new Set<string>()
  const values = entries.map((r) => {
    const site = traffic.sites?.rows[r.id]
    const video = traffic.youtube?.rows[r.id]
    const overlaps =
      site && (counted.has(site.domain) || [...domains].some((d) => site.domain.endsWith('.' + d)))
    const web = site && site.domain && valid(site.visits) && !overlaps ? site.visits : null
    if (site && web !== null) counted.add(site.domain)
    const yt = video && valid(video.views) && video.used > 0 && video.used <= video.total ? video.views : null
    const declined = video?.views != null && video.views < 0
    return {
      ...r,
      web,
      yt,
      overlaps,
      declined,
      used: yt !== null ? video!.used : 0,
      total: video?.total ?? 0,
    }
  })
  function measure(key: 'web' | 'yt') {
    const eligible = values.filter((v) => v[key] !== null)
    const sum = eligible.reduce((t, v) => t + v[key]!, 0)
    const shares = trafficBands.map((_, band) => {
      const group = eligible.filter((v) => v.point === band)
      const value = group.reduce((t, v) => t + v[key]!, 0)
      return { count: group.length, percent: group.length && sum > 0 ? (value / sum) * 100 : null }
    })
    return { sum, count: eligible.length, shares }
  }
  return {
    web: measure('web'),
    yt: measure('yt'),
    values,
    channels: values.reduce((t, v) => t + v.used, 0),
    mapped: values.reduce((t, v) => t + v.total, 0),
    webPeriod: traffic.sites?.period,
    ytPeriod: traffic.youtube?.period,
  }
}
export type Spectrum = ReturnType<typeof spectrum>
export function percentText(percent: number | null) {
  if (percent === null) return '—'
  if (percent > 0 && percent < 0.05) return '<0.1%'
  if (percent < 100 && percent > 99.95) return '>99.9%'
  return Number(percent.toFixed(1)) + '%'
}
