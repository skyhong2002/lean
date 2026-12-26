import { normalizeLink } from './links.ts'

type Tone = 'positive' | 'negative' | 'mixed' | 'neutral' | 'unknown'

interface Scope {
  source: string
  target: string
  start: number
  end: number
  unit: 'likes' | 'shares' | 'comments'
}

// 每筆為單一來源對一篇文章在 [start, end) 期間的互動增量，時間以 Unix 毫秒計。
export interface ToneObservation extends Scope {
  approved: boolean
  consented: boolean
  url: string
  count: number | null
  tone?: Tone
  basis?: string
}

interface Evidence {
  url: string
  count: number
  tone: Tone
  basis: string | null
}

export function summarizeTone(rows: readonly ToneObservation[]) {
  const buckets = new Map<string, { scope: Scope, articles: Map<string, Evidence | null> }>()
  for (const row of rows) {
    const { approved, consented, source, target, unit, start, end, count } = row
    if (approved !== true || consented !== true || !source?.trim() || !target?.trim()
      || !['likes', 'shares', 'comments'].includes(unit)
      || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end
      || count === null || !Number.isSafeInteger(count) || count < 0) continue
    const url = normalizeLink(row.url)
    if (!url) continue

    const scope = { source, target, unit, start, end }
    const key = JSON.stringify(scope)
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { scope, articles: new Map() }
      buckets.set(key, bucket)
    }
    const basis = row.basis?.trim() || null
    const tone = basis && row.tone && ['positive', 'negative', 'mixed', 'neutral'].includes(row.tone)
      ? row.tone : 'unknown'
    const previous = bucket.articles.get(url)
    // 同篇只計一次。增量衝突則整篇排除，判讀衝突則保留聲量並列為未知。
    if (previous === undefined) bucket.articles.set(url, { url, count, tone, basis })
    else if (!previous || previous.count !== count) bucket.articles.set(url, null)
    else if (previous.tone !== tone) bucket.articles.set(url, { url, count, tone: 'unknown', basis: null })
  }

  let omitted = rows.length
  const groups = Array.from(buckets.values()).flatMap(({ scope, articles }) => {
    const evidence = Array.from(articles.values()).filter(article => article !== null)
    const counts = { positive: 0, negative: 0, mixed: 0, neutral: 0, unknown: 0 }
    let total = 0
    for (const article of evidence) {
      counts[article.tone] += article.count
      total += article.count
    }
    if (!evidence.length || !Number.isSafeInteger(total)) return []
    omitted -= evidence.length
    return [{
      ...scope, evidence, counts, total, net: counts.positive - counts.negative,
      unknownRate: total ? counts.unknown / total : null,
    }]
  })
  return {
    groups, omitted,
    method: '依文章對指定對象的判讀依據分類。支持列正向，批評列負向，兩者兼具列混合，未表態列中立，缺乏依據或難判斷列未知。' +
      '淨聲量為正向聲量減負向聲量。未知比例為未知聲量除以同組總聲量。文章語氣不能推論分享者動機或受眾認同。',
    message: groups.length ? null : '目前沒有可用的授權聲量資料。',
  }
}
