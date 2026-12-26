import { ALL_MEDIA as MEDIA } from '../src/catalog.ts'
import type { Entry, Report } from '../src/community/types.ts'
import { canPublish, choiceCounts, sample } from './sample.ts'

export function distribution(entries: Entry[]): Report[] {
  const reports: Report[] = []
  for (const { id } of MEDIA) {
    const rows = entries.filter(entry => entry.answers[id]?.length)
    const total = rows.length
    const counts = choiceCounts(rows, id)
    // The denominator also reveals how many did not select a choice. Withhold the
    // entire medium so other counts cannot be used to recover a small group.
    if (!canPublish(Object.values(counts), total)) continue
    reports.push({ id, total, counts, sample: sample(rows, id) })
  }
  return reports
}
