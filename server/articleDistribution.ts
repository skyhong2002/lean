import type { Report, WindowInfo } from '../src/community/types.ts'
import { OPTIONS, type Choice } from '../src/model.ts'
import { canPublish } from './sample.ts'

export type ArticleGroup = {
  id: string
  version: number
  medium: string
  period: string
  question: string
  revealed: boolean
}

// A receipt is local to this article, question and phase. Withdrawal retires it.
export type ArticleResponse = ArticleGroup & {
  receipt: string
  revision: number
  consent: boolean
  choices: readonly Choice[] | null
}

type PublishedBrand = Pick<WindowInfo, 'period' | 'version'> & Pick<Report, 'id' | 'total' | 'counts'>

function comparable(group: ArticleGroup, brand?: PublishedBrand) {
  if (!brand || group.question !== 'leaning-v1' || brand.version !== 'media-v1' ||
      group.period !== brand.period || group.medium !== brand.id ||
      !canPublish(OPTIONS.map(o => brand.counts[o.id]), brand.total)) return null
  const { id, period, version, total, counts } = brand
  return { id, period, version, total, counts }
}

// Internal calculation only. Brand input must come from an approved window.
// Keep separate distributions, without joining receipts or pooling articles.
export function articleDistribution(group: ArticleGroup, rows: readonly ArticleResponse[], brand?: PublishedBrand) {
  const { id, version, medium, period, question, revealed } = group
  const latest = new Map<string, ArticleResponse>()
  const blocked = new Set<string>()
  const tied = new Set<string>()
  for (const row of rows) {
    if (row.id !== id || row.version !== version || row.medium !== medium || row.period !== period ||
        row.question !== question || row.revealed !== revealed || !row.receipt.trim()) continue
    const { receipt, revision } = row
    const previous = latest.get(receipt)
    if (!row.choices || !Number.isSafeInteger(revision) || revision < 1) {
      blocked.add(receipt)
    } else if (!previous || revision > previous.revision) {
      latest.set(receipt, row)
      tied.delete(receipt)
    } else if (revision === previous.revision) tied.add(receipt)
  }

  const counts = { blue: 0, green: 0, white: 0, red: 0, unclear: 0, unsure: 0, skip: 0 }
  let total = 0
  for (const { receipt, choices, consent } of latest.values()) {
    if (blocked.has(receipt) || tied.has(receipt) || consent !== true || !choices?.length ||
        new Set(choices).size !== choices.length || !choices.every((c): c is keyof typeof counts =>
          Object.hasOwn(counts, c) && (choices.length === 1 || !['unclear', 'unsure', 'skip'].includes(c)))) continue
    total++
    for (const choice of choices) counts[choice]++
  }

  const { skip, ...answers } = counts
  const answered = total - skip
  if (!canPublish(Object.values(counts), total) || !canPublish(Object.values(answers), answered)) return null
  return { id, version, medium, period, question, revealed, total, answered, counts, brand: comparable(group, brand) }
}
