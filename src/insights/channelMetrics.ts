// 有影儀表板的日期篩選含起訖兩日，時間點一律以毫秒計。
export function channelWindow(from: string, to: string) {
  const midnight = (day: string) => Date.parse(day + 'T00:00:00+08:00')
  const valid = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(midnight(day)) && new Date(day).toISOString().startsWith(day)
  if (!valid(from) || !valid(to) || from > to) return null
  return { start: midnight(from), end: midnight(to) + 86_400_000 }
}

type ChannelSnapshot = { channelId: string; observedAt: number; views: number | null }
type Video = { channelId: string; id: string; publishedAt: number; views: number | null }

// 僅供已獲准且已標準化的資料。影片按發布日選取，頻道統計按實際觀測時間選取。
export function channelMetrics(
  channelId: string, from: string, to: string,
  videos: readonly Video[], observations: readonly ChannelSnapshot[],
) {
  const range = channelWindow(from, to)
  if (!range) return null
  const within = (ms: number) => ms >= range.start && ms < range.end
  const clips = new Map<string, Video>()
  for (const video of videos) {
    if (video.channelId === channelId && within(video.publishedAt)) clips.set(video.id, video)
  }
  const values = observations.filter(row => row.channelId === channelId && within(row.observedAt)
    && row.views !== null && Number.isSafeInteger(row.views) && row.views >= 0)
    .sort((a, b) => a.observedAt - b.observedAt)
  const first = values.at(0)
  const last = values.at(-1)
  const delta = first && last && first.observedAt < last.observedAt && first.views !== null && last.views !== null
    ? last.views - first.views : null
  return {
    publishedCount: clips.size || null,
    videos: [...clips.values()],
    cumulativeViews: last?.views ?? null,
    delta,
    observedFrom: first?.observedAt ?? null,
    observedTo: last?.observedAt ?? null,
  }
}
