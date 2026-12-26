import { normalizeLink } from '../insights/links.ts'

// 僅傳入目前的審核結果。topicId 為核對過的事件，轉載與更新稿共用原稿的 storyId 和 sourceId。
export interface TopicReport {
  approved: boolean
  topicId: string
  storyId: string
  sourceId: string
  publishedAt: number
  url: string
}

// 每題一個現行決定。合併後在目標題指定人工補題理由、排除或延後。
export type TopicDecision = { topicId: string, reason: string } & (
  | { action: 'merge', into: string }
  | { action: 'defer', until: number }
  | { action: 'exclude' | 'manual' }
)

function validTime(time: number) {
  return Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime())
}

function resolveTopics(decisions: readonly TopicDecision[], now: number) {
  const rules = new Map<string, TopicDecision>()
  for (const rule of decisions) {
    const id = rule.topicId.trim()
    if (!id || !rule.reason.trim() || rules.has(id)
      || (rule.action === 'defer' && !validTime(rule.until))
      || (rule.action === 'merge' && !rule.into.trim())) throw new Error('請核對議題決定與理由。')
    rules.set(id, rule)
  }
  return (id: string) => {
    const seen = new Set<string>()
    let rule = rules.get(id)
    while (rule?.action === 'merge') {
      if (seen.has(id)) throw new Error('議題不能循環合併。')
      seen.add(id)
      id = rule.into.trim()
      rule = rules.get(id)
    }
    if (rule?.action === 'exclude' || (rule?.action === 'defer' && now < rule.until)) return null
    return { id, impact: rule?.action === 'manual' ? rule.reason.trim() : null }
  }
}

// 編輯待審清單，時間為 Unix 毫秒，含起訖。人工補題也須附核准的近期原始出處。
export function recentTopics(
  reports: readonly TopicReport[], decisions: readonly TopicDecision[], since: number, now: number,
) {
  if (!validTime(since) || !validTime(now) || since > now) throw new RangeError('請核對選題期間。')
  const resolve = resolveTopics(decisions, now)
  type Evidence = Omit<TopicReport, 'approved'>
  const groups = new Map<string, { impact: string | null, reports: Evidence[] }>()
  for (const report of reports) {
    const { approved, publishedAt } = report
    if (approved !== true || !validTime(publishedAt) || publishedAt > now) continue
    const url = normalizeLink(report.url)
    const topicId = report.topicId.trim()
    const sourceId = report.sourceId.trim()
    const storyId = report.storyId.trim()
    if (!url || !topicId || !sourceId || !storyId) continue
    const target = resolve(topicId)
    if (!target) continue
    const group = groups.get(target.id) ?? { impact: target.impact, reports: [] }
    group.reports.push({ topicId, sourceId, storyId, publishedAt, url })
    groups.set(target.id, group)
  }

  const candidates = Array.from(groups).flatMap(([topicId, group]) => {
    // 先按首發時間去重，再取期間，以免舊稿重刊讓事件看似剛發生。
    const stories = new Set<string>()
    const urls = new Set<string>()
    const evidence = group.reports.sort((a, b) => a.publishedAt - b.publishedAt
      || a.url.localeCompare(b.url) || a.sourceId.localeCompare(b.sourceId)
      || a.storyId.localeCompare(b.storyId) || Number(b.topicId === topicId) - Number(a.topicId === topicId)
      || a.topicId.localeCompare(b.topicId))
      .filter(({ storyId, url, publishedAt }) => {
        const duplicate = stories.has(storyId) || urls.has(url)
        stories.add(storyId)
        urls.add(url)
        return !duplicate && publishedAt >= since
      })
    const sources = [...new Set(evidence.map(item => item.sourceId))]
    if (!evidence.length || (sources.length < 2 && !group.impact)) return []
    const reason = group.impact ? '人工補題：' + group.impact : `期間內有 ${sources.length} 個來源、${evidence.length} 篇不同稿件。`
    return [{
      topicId, evidence, sources, reason,
      firstAt: evidence[0].publishedAt, lastAt: evidence[evidence.length - 1].publishedAt,
    }]
  })
  candidates.sort((a, b) => b.lastAt - a.lastAt || a.topicId.localeCompare(b.topicId))
  return {
    since, now, candidates,
    message: candidates.length ? null : '目前沒有符合選題條件的已核准來源資料。',
  }
}
