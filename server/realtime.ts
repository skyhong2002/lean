import { ALL_MEDIA } from '../src/catalog.ts'
import { OPTIONS, observationPeriod, type Choice } from '../src/model.ts'
import { digest, validDraft } from './privacy.ts'

// Isolated live responses. Never query or repurpose submissions collected
// under the earlier consent terms. Keep no names, IPs or submission log.
export function realtime(limit = 50_000) {
  const rows = new Map<string, { id: string; choices: Choice[]; expires: number }>()
  function expire(now = Date.now()) {
    let changed = false
    for (const [key, row] of rows)
      if (row.expires <= now) {
        rows.delete(key)
        changed = true
      }
    return changed
  }
  function write(input: unknown, now = Date.now()) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false
    const { receipt, id, choices, consent } = input as Record<string, unknown>
    if (
      typeof receipt !== 'string' ||
      !/^[a-f0-9]{64}$/.test(receipt) ||
      typeof id !== 'string' ||
      !ALL_MEDIA.some((m) => m.id === id)
    )
      return false
    const key = digest(id + ':' + receipt)
    if (choices === null) {
      rows.delete(key)
      return true
    }
    if (consent !== true || !validDraft(observationPeriod(), { [id]: choices })) return false
    if (rows.size >= limit && !rows.has(key)) return 'full'
    rows.set(key, { id, choices: [...(choices as Choice[])], expires: now + 28 * 86400000 })
    return true
  }
  function read(now = Date.now()) {
    const reports = new Map<string, { id: string; total: number; counts: Record<Choice, number> }>()
    for (const { id, choices, expires } of rows.values()) {
      if (expires <= now) continue
      let report = reports.get(id)
      if (!report) {
        report = {
          id,
          total: 0,
          counts: Object.fromEntries(OPTIONS.map((o) => [o.id, 0])) as Record<Choice, number>,
        }
        reports.set(id, report)
      }
      report.total++
      for (const choice of choices) report.counts[choice]++
    }
    return [...reports.values()]
  }
  function current(receipt: unknown, id: unknown) {
    if (typeof receipt !== 'string' || !/^[a-f0-9]{64}$/.test(receipt) || typeof id !== 'string') return false
    return (rows.get(digest(id + ':' + receipt))?.expires ?? 0) > Date.now()
  }
  return { read, write, expire, current }
}
