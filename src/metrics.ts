// One in-memory trial. No identifiers, media names or political selections.
export type SessionMetrics = {
  startedAt: number | null
  completedMs: number | null
  allSkipped: boolean
  unfamiliar: number
  eligible: boolean
  unexportedPreview: boolean
  previews: number
  cancelled: number
  downloads: number
  copiedTexts: number
  nativeRequests: number
  nativeCancelled: number
  nativeReturned: number
}

export function newMetrics(): SessionMetrics {
  return {
    startedAt: null, completedMs: null, allSkipped: false, unfamiliar: 0,
    eligible: false, unexportedPreview: false, previews: 0, cancelled: 0, downloads: 0, copiedTexts: 0,
    nativeRequests: 0, nativeCancelled: 0, nativeReturned: 0,
  }
}

export type ShareEvent = 'previews' | 'exitPreview' | 'downloads' | 'copiedTexts' |
  'nativeRequests' | 'nativeCancelled' | 'nativeReturned'

export function recordShare(metrics: SessionMetrics, event: ShareEvent): SessionMetrics {
  if (event === 'exitPreview') {
    if (!metrics.unexportedPreview) return metrics
    return { ...metrics, cancelled: metrics.cancelled + 1, unexportedPreview: false }
  }
  const next = { ...metrics, [event]: metrics[event] + 1 }
  if (event === 'previews') next.unexportedPreview = true
  if (event === 'downloads' || event === 'copiedTexts' || event === 'nativeReturned') {
    next.unexportedPreview = false
  }
  return next
}

export function recordCompletion(
  metrics: SessionMetrics, now: number, skipped: number, unfamiliar: number, total: number,
): SessionMetrics {
  if (metrics.startedAt === null || metrics.completedMs !== null) return metrics
  return {
    ...metrics, completedMs: Math.max(0, now - metrics.startedAt),
    allSkipped: skipped === total, unfamiliar,
  }
}
