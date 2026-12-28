// Local play build only. The trend API reports cumulative channel views by
// Taipei calendar day. Its dailyViews field can mix estimates and actuals.
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { channelMapKey, posterChannels as playChannels } from './playChannels.ts'
import type { TrackedChannel } from '../src/insights/rankedChannels.ts'

type Feed = {
  data?: { rows?: { date: string; views: number | null }[] }
  meta?: {
    timezone?: string
    coverage?: { channelId?: number; channelTitle?: string }
  }
}

export function monthBounds(month: string, now = Date.now()) {
  if (!/^20\d\d(0[1-9]|1[0-2])$/.test(month)) throw Error('網站流量月份不符。')
  const year = Number(month.slice(0, 4))
  const m = Number(month.slice(4))
  if (Date.UTC(year, m, 1) - 8 * 3600000 > now) throw Error('請選擇已結束的月份。')
  const last = (n: number) => new Date(Date.UTC(year, n, 0)).toISOString().slice(0, 10)
  return { from: last(m - 1), to: last(m), period: year + '.' + month.slice(4) }
}

export function observedDelta(channel: TrackedChannel, raw: unknown, dates: ReturnType<typeof monthBounds>) {
  const { data, meta } = (raw ?? {}) as Feed
  const rows = data?.rows
  const coverage = meta?.coverage
  if (
    !Array.isArray(rows) ||
    meta?.timezone !== 'Asia/Taipei' ||
    coverage?.channelId !== Number(channel.id) ||
    coverage.channelTitle !== channel.title
  )
    return null
  const read = (day: string) => {
    const matches = rows.filter((row) => row?.date === day)
    const count = matches[0]?.views
    return matches.length === 1 && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
      ? count
      : null
  }
  const first = read(dates.from)
  const last = read(dates.to)
  // Deleted videos and corrections can lower a channel's cumulative total.
  // Keep that adjustment until all channels for the outlet have been added.
  return first !== null && last !== null ? last - first : null
}

type Entry = { views: number | null; used: number; total: number }
type Roster = ReturnType<typeof playChannels>
export async function youtubeSnapshot(
  month: string,
  roster: Roster,
  fetchTrend: (channel: TrackedChannel, range: ReturnType<typeof monthBounds>) => Promise<unknown>,
) {
  const range = monthBounds(month)
  const rows: Record<string, Entry> = {}
  const channelIds = new Set<string>()
  const youtubeIds = new Set<string>()
  const missing: string[] = []
  for (const [id, list] of Object.entries(roster)) {
    let views = 0,
      used = 0,
      total = 0
    for (const channel of list) {
      // YouTube-only links have no matching dashboard series.
      if (!('id' in channel) || typeof channel.id !== 'string') continue
      if (
        !/^[1-9]\d*$/.test(channel.id) ||
        !/^UC[\w-]{22}$/.test(channel.youtubeId) ||
        channelIds.has(channel.id) ||
        youtubeIds.has(channel.youtubeId)
      )
        throw Error('頻道代碼重複或無效。')
      channelIds.add(channel.id)
      youtubeIds.add(channel.youtubeId)
      total++
      const tracked = { ...channel, id: channel.id }
      const delta = observedDelta(tracked, await fetchTrend(tracked, range), range)
      if (delta === null) {
        missing.push(channel.id)
        continue
      }
      views += delta
      if (!Number.isSafeInteger(views)) throw Error('觀看增量超出範圍。')
      used++
    }
    rows[id] = { views: used ? views : null, used, total }
  }
  return { ...range, rows, missing, mapping: channelMapKey(roster), fetchedAt: new Date().toISOString() }
}

if (import.meta.main) {
  const { month, ranked } = JSON.parse(readFileSync('private/play-data.json', 'utf8'))
  let next = 0
  const snapshot = await youtubeSnapshot(month, playChannels(ranked), async (channel, range) => {
    const { from, to } = range
    const url = new URL('https://youtube.observe.tw/api/v1/channels/' + channel.id + '/trends')
    url.search = new URLSearchParams({ mode: 'observed', from, to, limit: '40' }).toString()
    await delay(Math.max(0, next - Date.now()))
    next = Date.now() + 1100 // anonymous API budget 60/minute
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      credentials: 'omit',
    })
    if (!response.ok) throw Error('有影頻道 ' + channel.id + ' HTTP ' + response.status)
    const body = await response.json()
    console.log(channel.title, observedDelta(channel, body, range) ?? '缺值')
    return body
  })
  if (!Object.values(snapshot.rows).some((row) => row.used)) throw Error('沒有可核對的觀測。')
  writeFileSync('private/play-youtube.json', JSON.stringify(snapshot), { mode: 0o600 })
}
