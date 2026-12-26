const tones = ['positive', 'neutral', 'negative', 'unknown'] as const
const kinds = ['description', 'quotation', 'irony', 'other'] as const
type Tone = typeof tones[number]
type Reading = { tone: Tone, seconds: number }
type Review = { reviewerId: string, tone: Tone }

export interface TonePair {
  // 同一份材料版本與判讀對象共用一個代碼，不傳入原文或人名。
  materialId: string
  approved: boolean
  kind: typeof kinds[number]
  independent: boolean
  humans: readonly [Review, Review]
  headline: Reading
  withContext: Reading
}

function usable(pair: TonePair) {
  const { humans, independent, kind, headline, withContext } = pair
  return independent === true && kinds.includes(kind)
    && humans?.length === 2 && humans.every(h => h?.reviewerId?.trim() && tones.includes(h.tone))
    && humans[0].reviewerId.trim() !== humans[1].reviewerId.trim()
    && [headline, withContext].every(r => tones.includes(r?.tone) && Number.isFinite(r.seconds) && r.seconds >= 0)
}

function summarize(pairs: TonePair[]) {
  const total = pairs.length
  const disagreements = pairs.filter(({ humans: [a, b] }) => a.tone !== b.tone).length
  const bothUnknown = pairs.filter(({ humans }) => humans.every(h => h.tone === 'unknown')).length
  function measure(mode: 'headline' | 'withContext') {
    let seconds = 0, unknown = 0, errors = 0, scored = 0, classifiedWithoutConsensus = 0
    for (const pair of pairs) {
      const { tone, seconds: elapsed } = pair[mode]
      const [a, b] = pair.humans
      seconds += elapsed
      if (tone === 'unknown') unknown++
      else if (a.tone !== b.tone || a.tone === 'unknown') classifiedWithoutConsensus++
      else {
        scored++
        if (tone !== a.tone) errors++
      }
    }
    return {
      seconds, unknown, unknownRate: unknown / total, classifiedWithoutConsensus,
      errors, scored, errorRate: scored ? errors / scored : null,
    }
  }
  return {
    total, disagreements, disagreementRate: disagreements / total, bothUnknown,
    headline: measure('headline'), withContext: measure('withContext'),
  }
}

export function compareTone(pairs: readonly TonePair[]) {
  const unique = new Map<string, TonePair | null>()
  for (const pair of pairs) {
    const id = pair.materialId?.trim()
    if (!id || pair.approved !== true) continue
    // 重複代碼整組退回核對，避免任選有利的一筆。
    unique.set(id, unique.has(id) || !usable(pair) ? null : pair)
  }
  const valid = Array.from(unique.values()).filter(pair => pair !== null)
  return {
    omitted: pairs.length - valid.length,
    overall: valid.length ? summarize(valid) : null,
    byKind: kinds.flatMap(kind => {
      const rows = valid.filter(pair => pair.kind === kind)
      return rows.length ? [{ kind, ...summarize(rows) }] : []
    }),
    message: valid.length ? null : '目前沒有可用的授權配對材料與獨立人工判讀。',
  }
}
