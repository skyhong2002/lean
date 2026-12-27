import { ALL_MEDIA } from '../src/catalog.ts'
import { observationPeriod } from '../src/model.ts'
import { digest } from './privacy.ts'

// This store belongs to the private scale preview. It never reads the
// multiple-choice stream, or a previous consent or research dataset.
export function duoStore(limit = 5000) {
  const rows = new Map<string, { id: string; point: number; period: string; expires: number }>()
  function keyFor(id: unknown, receipt: unknown) {
    if (
      typeof id !== 'string' ||
      !ALL_MEDIA.some((m) => m.id === id) ||
      typeof receipt !== 'string' ||
      !/^[a-f0-9]{64}$/.test(receipt)
    )
      return
    return digest(id + ':' + receipt)
  }
  function write(input: unknown, now = Date.now()) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false
    const { id, receipt, consent, point, period } = input as Record<string, unknown>
    const key = keyFor(id, receipt)
    if (!key || typeof id !== 'string') return false
    if (point === null) {
      rows.delete(key)
      return true
    }
    if (
      consent !== true ||
      typeof point !== 'number' ||
      !Number.isInteger(point) ||
      point < 0 ||
      point > 4 ||
      period !== observationPeriod(new Date(now))
    )
      return false
    if (!rows.has(key) && rows.size >= limit) return 'full'
    rows.set(key, { id, point, period, expires: now + 28 * 86400000 })
    return true
  }
  function current(receipt: unknown, id: unknown) {
    const key = keyFor(id, receipt)
    return !!key && (rows.get(key)?.expires ?? 0) > Date.now()
  }
  function expire(now = Date.now()) {
    const before = rows.size
    for (const [key, row] of rows) if (row.expires <= now) rows.delete(key)
    return before !== rows.size
  }
  function read(now = Date.now()) {
    const groups = new Map<string, { id: string; period: string; counts: number[] }>()
    for (const { id, point, period, expires } of rows.values()) {
      if (expires <= now) continue
      const key = id + ':' + period
      const group = groups.get(key) ?? { id, period, counts: [0, 0, 0, 0, 0] }
      group.counts[point]++
      groups.set(key, group)
    }
    return [...groups.values()]
  }
  return { current, write, expire, read }
}
