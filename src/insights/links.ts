type MatchEvidence = 'short-link' | 'redirect' | 'revision'

export interface LinkObservation {
  approved: boolean
  url: string
  source: 'article' | 'official-post'
  observedAt: string
  match?: { approved: boolean, canonical: string, evidence: MatchEvidence }
}

interface IndexedLink extends Pick<LinkObservation, 'url' | 'source' | 'observedAt'> {
  evidence: 'same-url' | MatchEvidence
  trackingRemoved: boolean
}

// 其他參數或片段可能含有個資，也可能用來區分稿件，整筆略過。
export function normalizeLink(input: string): string | null {
  if (!/^https:\/\/[^/]/i.test(input) || /[\s\\#]/.test(input)) return null
  let url: URL
  try { url = new URL(input) } catch { return null }
  if (url.username || url.password || url.port || !/\.[a-z][a-z0-9-]+$/i.test(url.hostname)
    || /\.(localhost|local|internal)$/.test(url.hostname)) return null
  for (const key of url.searchParams.keys()) {
    if (!/^(utm_\w+|fbclid|gclid|msclkid)$/i.test(key)) return null
  }
  return url.origin + url.pathname
}

// Check the source calendar day before applying its offset. Date.parse
// alone normalizes impossible dates, e.g. 2026-02-29 to 2026-03-01.
function validObservationTime(value: string) {
  if (!/(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) return false
  const parts = /^\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})[Tt ]/.exec(value)
  if (!parts) return false
  const day = parts[1] + '-' + parts[2].padStart(2, '0') + '-' + parts[3].padStart(2, '0')
  return Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day
}

// 僅收錄已核准的公開觀測。短網址、轉址和更新稿逐筆核對，不沿用其他觀測的判定。
export function indexLinks(records: readonly LinkObservation[]) {
  const groups = new Map<string, IndexedLink[]>()
  let omitted = 0
  for (const { url: raw, source, observedAt, approved, match } of records) {
    const url = normalizeLink(raw)
    if (approved !== true || !url || !['article', 'official-post'].includes(source)
      || !validObservationTime(observedAt)) {
      omitted++
      continue
    }
    const target = match?.approved === true && ['short-link', 'redirect', 'revision'].includes(match.evidence)
      ? normalizeLink(match.canonical) : null
    const canonical = target ?? url
    const observations = groups.get(canonical) ?? []
    observations.push({
      url, source, observedAt: new Date(observedAt).toISOString(),
      evidence: target && match ? match.evidence : 'same-url',
      trackingRemoved: raw.includes('?'),
    })
    groups.set(canonical, observations)
  }
  return {
    groups: Array.from(groups, ([canonical, observations]) => ({ canonical, observations })),
    omitted,
    correction: 'https://github.com/skyhong2002/lean/issues/new',
  }
}
