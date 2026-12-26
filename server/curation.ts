// Private editorial records. Times are epoch milliseconds and end dates are exclusive.
// Keep the original URL and correction history with each (id, version). Approval
// covers only this excerpt, including its use before revealing the source.
export type Material = {
  id: string
  version: number
  source: string
  url: string
  excerpt: string
  context: string
  publishedAt: number
  checkedAt: number
  status: 'active' | 'withdrawn' | 'unavailable' | 'replaced'
  period: { start: number; end: number }
  candidates: string[]
  rationale: string
  duplicates: string
  gaps: string
  corrections: string
  license: { reference: string; approved: boolean; startsAt: number; expiresAt: number }
}

function filled(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0
}

function originalLink(url: string) {
  if (!filled(url) || !/^https:\/\//i.test(url) || /[\s\\]/.test(url)) return false
  try {
    const link = new URL(url)
    return !link.username && !link.password
  } catch {
    return false
  }
}

export function readable(item: Material, now: number): boolean {
  if (item?.status !== 'active' || !item.period || item.license?.approved !== true) return false
  const { publishedAt, checkedAt, period, candidates, license } = item
  if (![now, publishedAt, checkedAt, period.start, period.end, license.startsAt, license.expiresAt]
    .every(time => Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime()))) return false
  return Number.isSafeInteger(item.version) && item.version > 0 &&
    [item.id, item.source, item.excerpt, item.context, item.rationale, item.duplicates,
      item.gaps, item.corrections, license.reference].every(filled) &&
    Array.isArray(candidates) && candidates.every(filled) && candidates.includes(item.source) &&
    originalLink(item.url) && period.start <= publishedAt && publishedAt < period.end &&
    publishedAt <= checkedAt && checkedAt <= now && license.startsAt <= now && now < license.expiresAt
}

// Resolve revisions before checking eligibility. A withdrawal, ambiguous revision
// or expired license must never put an older excerpt back in circulation.
export function currentMaterials(items: readonly Material[], now: number): Material[] {
  const latest = new Map<string, Material>()
  const seen = new Set<string>()
  const blocked = new Set<string>()
  for (const item of items) {
    if (!filled(item?.id)) continue
    const previous = latest.get(item.id)
    const key = item.id + ':' + item.version
    if (!Number.isSafeInteger(item.version) || item.version <= 0 || seen.has(key)) {
      blocked.add(item.id)
    } else if (!previous || item.version > previous.version) {
      latest.set(item.id, item)
    }
    seen.add(key)
  }
  return [...latest.values()].filter(item => !blocked.has(item.id) && readable(item, now))
}
