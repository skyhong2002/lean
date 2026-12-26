import { describe, expect, it } from 'vitest'
import { channelMetrics, channelWindow } from '../src/insights/channelMetrics'

const day = '2026-12-25'
const start = Date.parse('2026-12-24T16:00:00Z')
const end = start + 86_400_000
const video = { channelId: 'a', id: 'v', publishedAt: start, views: null }
const point = { channelId: 'a', observedAt: start, views: 15 }

describe('有影儀表板的頻道與日期', () => {
  it('依台北日曆日含起訖兩日，拒絕無效日期', () => {
    expect(channelWindow(day, '2026-12-26')).toEqual({ start, end: end + 86_400_000 })
    expect(channelWindow('2026-02-29', day)).toBeNull()
    expect(channelWindow(day, '2026-12-24')).toBeNull()
    expect(channelWindow('', day)).toBeNull()
  })

  it('按頻道與發布日篩選，同片不重複，同品牌不跨頻道合計', () => {
    const result = channelMetrics('a', day, day, [
      video, video, { ...video, id: 'other', channelId: 'b' },
      { ...video, id: 'next', publishedAt: end },
    ], [
      { ...point, observedAt: end - 1, views: 10 }, point, { ...point, channelId: 'b', views: 100 },
      { ...point, observedAt: end, views: 20 }, { ...point, observedAt: start - 1, views: 9 },
    ])
    expect(result).toEqual({
      publishedCount: 1, videos: [video], cumulativeViews: 10, delta: -5,
      observedFrom: start, observedTo: end - 1,
    })
  })

  it('區分未收錄、實測為零和無法相減的快照', () => {
    expect(channelMetrics('a', day, day, [], [])).toMatchObject({
      publishedCount: null, cumulativeViews: null, delta: null,
    })
    expect(channelMetrics('a', day, day, [], [
      { ...point, views: 0 }, { ...point, observedAt: end - 1, views: null },
    ])).toMatchObject({ cumulativeViews: 0, delta: null })
  })
})
