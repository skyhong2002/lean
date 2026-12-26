import { indexLinks, type LinkObservation } from './links.ts'
import { interactionTimeline, type InteractionSnapshot, type SnapshotPolicy } from './snapshots.ts'

type RankingOptions = {
  date: string
  basis: 'increase' | 'cumulative'
  limit?: number
  policy: SnapshotPolicy | null
  now: number
}

// 以核准的 policy 選定單一來源，無授權傳 null。快照的 linkId 使用 indexLinks 的 canonical。
// date 為台灣日期 YYYY-MM-DD，now 與回傳的觀測時間均為 Unix 毫秒。
// 顯示 rows 時請一併顯示 scope，無資料則顯示 message。目前沒有接入任何分享統計來源。
export function dailyShareRanking(
  links: readonly LinkObservation[],
  snapshots: readonly InteractionSnapshot[],
  { date, basis, limit = 100, policy, now }: RankingOptions,
) {
  const midnight = Date.parse(date + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(midnight)
    || new Date(midnight).toISOString().slice(0, 10) !== date) throw new RangeError('日期無效')
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('名次須為正整數')
  if (basis !== 'increase' && basis !== 'cumulative') throw new RangeError('請選擇排序依據')

  const start = midnight - 8 * 3_600_000
  const end = start + 86_400_000
  const byLink = new Map<string, InteractionSnapshot[]>()
  for (const row of snapshots) {
    if (row.source !== policy?.source) continue
    const series = byLink.get(row.linkId) ?? []
    series.push(row)
    byLink.set(row.linkId, series)
  }
  const entries = indexLinks(links).groups.flatMap(({ canonical: url, observations }) => {
    if (!observations.some(observation => Date.parse(observation.observedAt) <= now)) return []
    const series = interactionTimeline(byLink.get(url) ?? [], url, policy, now)
    const day = series.filter(point => point.observedAt >= start && point.observedAt < end)
    const last = day.at(-1)
    if (!last || last.shares === null) return []
    const first = day[0]
    let shares = last.shares
    if (basis === 'increase') {
      if (day.length < 2 || first.shares === null ||
        day.slice(1).some(point => point.delta.shares === null || point.delta.shares < 0)) return []
      shares -= first.shares
    }
    return [{
      url, source: last.source, shares, basis, observedAt: last.observedAt,
      from: basis === 'increase' ? first.observedAt : null,
    }]
  })
  entries.sort((a, b) => b.shares - a.shares || a.url.localeCompare(b.url, 'en'))
  let rank = 0
  const rows = entries.flatMap((entry, index) => {
    if (entry.shares !== entries[index - 1]?.shares) rank = index + 1
    return rank <= limit ? [{ rank, ...entry }] : []
  })
  return {
    date, basis, limit, rows, eligible: entries.length,
    scope: '只涵蓋所選來源中經核准收錄且有觀測值的連結，不能代表全網。分享數相同者並列，末位同分全列，名額不足不補。' +
      (basis === 'increase'
        ? '依台灣當日首末觀測間的分享增量排序。觀測不足兩次、期間缺測或計數回落者略過。'
        : '依台灣當日最後一次觀測的累計分享數排序，末次缺測者略過。'),
    message: rows.length ? null : '此來源及日期沒有可用的分享統計。',
  }
}
