const metrics = ['likes', 'shares', 'comments'] as const
type Metric = typeof metrics[number]
type Counts = Record<Metric, number | null>

export interface InteractionSnapshot extends Counts {
  source: string
  linkId: string
  observedAt: number
  status: 'observed' | 'missing' | 'deleted' | 'outage'
}

export interface InteractionPoint extends InteractionSnapshot {
  delta: Counts
}

// 由來源審查者提供，不從快照推定授權。所有時間以毫秒計。
export interface SnapshotPolicy {
  source: string
  approved: boolean
  fields: readonly Metric[]
  intervalMs: number
  retentionMs: number
  validFrom: number
  validUntil: number
}

function validCounts(row: InteractionSnapshot, fields: readonly Metric[]) {
  if (row.status !== 'observed') {
    return ['missing', 'deleted', 'outage'].includes(row.status) && metrics.every(key => row[key] === null)
  }
  return metrics.some(key => row[key] !== null) && metrics.every(key => {
    const value = row[key]
    return value === null || (fields.includes(key) && Number.isSafeInteger(value) && value >= 0)
  })
}

// 僅比較同一來源、同一連結的相鄰快照。首筆與缺測後不補零，回落保留負值。
export function interactionTimeline(
  rows: readonly InteractionSnapshot[], linkId: string, policy: SnapshotPolicy | null, now: number,
): InteractionPoint[] {
  if (policy?.approved !== true || !linkId.trim() || !policy.source.trim()) return []
  const { source, fields, validFrom, validUntil, intervalMs, retentionMs } = policy
  if (![now, validFrom, validUntil, intervalMs, retentionMs].every(Number.isSafeInteger)
    || now < validFrom || now >= validUntil || intervalMs <= 0 || retentionMs <= 0
    || !Array.isArray(fields) || !fields.length || !fields.every(key => metrics.includes(key))) return []

  const series = rows.filter(row => row.source === source && row.linkId === linkId
    && row.observedAt >= validFrom && row.observedAt <= now && now - row.observedAt < retentionMs)
    .sort((a, b) => a.observedAt - b.observedAt)

  const timeline: InteractionPoint[] = []
  for (const row of series) {
    const { observedAt, status, likes, shares, comments } = row
    const previous = timeline.at(-1)
    if (!Number.isSafeInteger(observedAt) || !validCounts(row, fields)
      || (previous && observedAt - previous.observedAt < intervalMs)) return []

    const delta: Counts = { likes: null, shares: null, comments: null }
    if (previous) {
      for (const key of metrics) {
        const before = previous[key]
        const after = row[key]
        if (before !== null && after !== null) delta[key] = after - before
      }
    }
    timeline.push({ source, linkId, observedAt, status, likes, shares, comments, delta })
  }
  return timeline
}
