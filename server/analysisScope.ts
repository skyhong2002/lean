import { readable, type Material } from './curation.ts'

export type AnalysisMaterial = Material & { machine: Material['license'] }
type Selection = {
  version: string
  sources: readonly string[]
  start: number
  end: number
  exclusions: string
}

function filled(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function validPeriod(start: number, end: number) {
  if (![start, end].every(time => new Date(time).getTime() === time)) return false
  if (end - start === 7 * 86_400_000) return true
  const taipei = 8 * 3_600_000
  const month = new Date(start + taipei)
  const first = Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)
  return start + taipei === first && end + taipei === month.setUTCMonth(month.getUTCMonth() + 1)
}

// Editors supply the current revisions after applying exclusions. Reject the
// entire selection on error so coverage cannot silently change between runs.
export function freezeScope(rule: Selection, items: readonly AnalysisMaterial[], now: number) {
  const { version, sources, start, end, exclusions } = rule
  if (!filled(version) || !filled(exclusions) || !validPeriod(start, end) || end > now ||
      !sources.length || !sources.every(filled) || new Set(sources).size !== sources.length ||
      !items.length || new Set(items.map(item => item.id)).size !== items.length) return null

  let expiresAt = Infinity
  for (const item of items) {
    const { source, publishedAt, license, machine } = item
    if (!sources.includes(source) || publishedAt < start || publishedAt >= end ||
        !readable(item, now) || !readable({ ...item, license: machine }, now)) return null
    expiresAt = Math.min(expiresAt, license.expiresAt, machine.expiresAt)
  }
  const materials = items.map(({ id, version, source, url, publishedAt, excerpt, license, machine }) =>
    Object.freeze({ id, version, source, url, publishedAt, excerpt,
      license: license.reference, machine: machine.reference }))
  const coverage = sources.map(source => Object.freeze({
    source, count: materials.filter(item => item.source === source).length,
  }))
  return Object.freeze({ version, start, end, exclusions, frozenAt: now, expiresAt,
    coverage: Object.freeze(coverage), materials: Object.freeze(materials) })
}

export type AnalysisScope = NonNullable<ReturnType<typeof freezeScope>>

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function active(scope: AnalysisScope, now: number) {
  return Number.isSafeInteger(now) && scope.frozenAt <= now && now < scope.expiresAt
}

function quotedOnce(excerpt: string, quote: unknown) {
  if (!filled(quote)) return false
  const start = excerpt.indexOf(quote)
  return start >= 0 && excerpt.indexOf(quote, start + 1) < 0
}

export function hasEvidence(scope: AnalysisScope, evidence: unknown, now: number): boolean {
  if (!active(scope, now) || !record(evidence) || Object.keys(evidence).length !== 3) return false
  const { id, version, quote } = evidence
  const item = scope.materials.find(row => row.id === id && row.version === version)
  return !!item && quotedOnce(item.excerpt, quote)
}

// One machine proposal per article revision, including explicit abstentions.
// Passing this check only admits the batch to editorial review.
export function validProposals(scope: AnalysisScope, output: unknown, now: number): boolean {
  if (!active(scope, now) || !Array.isArray(output) || output.length !== scope.materials.length) return false
  const remaining = new Map(scope.materials.map(item => [item.id, item]))
  for (const row of output) {
    if (!record(row) || row.scopeVersion !== scope.version || !filled(row.id)) return false
    const item = remaining.get(row.id)
    if (!item || item.version !== row.version) return false
    remaining.delete(row.id)
    const size = Object.keys(row).length
    if (row.status === 'unknown') {
      if (size !== 5 || !filled(row.reason)) return false
    } else if (row.status !== 'proposed' || size !== 6 || !filled(row.finding) ||
        !quotedOnce(item.excerpt, row.quote)) return false
  }
  return true
}

// Use the same reviewed brand boundaries as the human ballot. A source key
// identifies a specific feed, so missing video coverage stays visible.
export function freezeRankedScope(roster: import('./roster.ts').Roster, rule: Omit<Selection,'sources'|'version'>,
  items: readonly AnalysisMaterial[], now: number) {
  const sources = roster.sites.flatMap(site => [
    ...(site.tagId ? ['tag:'+site.tagId] : []),
    ...site.channels.filter(channel=>!channel.referenceOnly).map(channel=>'youtube:'+channel.youtubeId),
  ])
  return freezeScope({...rule, version:roster.version + ':' + rule.start + ':' + rule.end, sources},items,now)
}
