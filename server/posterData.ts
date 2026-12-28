import { readFileSync, existsSync } from 'node:fs'
import type { Traffic } from '../src/play/posterTraffic.ts'
import { channelMapKey, posterChannels as playChannels } from './playChannels.ts'
import type { Bundle } from '../src/play/feeds.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
import { posterDomain } from './posterSites.ts'
import { monthBounds } from './posterYoutube.ts'

// Only embed the per-outlet metrics. Raw API responses stay outside the client.
export function posterData(bundle: Bundle) {
  const result: Traffic = {}
  const bounds = monthBounds(bundle.month)
  const domains = new Map(ALL_MEDIA.map((m) => [m.id, posterDomain(m.url)]))
  const channels = playChannels(bundle.ranked)
  for (const key of ['sites', 'youtube'] as const) {
    const path = 'private/play-' + key + '.json'
    if (!existsSync(path)) continue
    const { period, fetchedAt, rows, mapping, from, to, unit } = JSON.parse(readFileSync(path, 'utf8'))
    if (
      (key === 'youtube' && (mapping !== channelMapKey(channels) || from !== bounds.from || to !== bounds.to)) ||
      (key === 'sites' && unit !== 'million-taiwan-visits') ||
      period !== bounds.period ||
      !Number.isFinite(Date.parse(fetchedAt)) ||
      !rows
    ) {
      console.warn('略過月份或時間不符的流量快照', key)
      continue
    }
    result[key] = { period, fetchedAt, rows: {} }
    for (const { id } of bundle.rows) {
      const row = rows[id]
      if (!row) continue
      if (key === 'sites') {
        const { domain, visits } = row
        if (typeof domain === 'string' && domain === domains.get(id) && Number.isFinite(visits) && visits >= 0)
          result.sites!.rows[id] = { domain, visits }
      } else {
        const { views, used, total } = row
        const count = channels[id]?.filter((c) => 'id' in c).length ?? 0
        if (
          total === count &&
          Number.isSafeInteger(used) &&
          used >= 0 &&
          used <= total &&
          (used === 0 ? views === null : Number.isSafeInteger(views))
        )
          result.youtube!.rows[id] = { views, used, total }
      }
    }
  }
  if (
    process.env.LEAN_REQUIRE_TRAFFIC === '1' &&
    (!Object.keys(result.sites?.rows ?? {}).length ||
      !Object.values(result.youtube?.rows ?? {}).some((r) => r.used && r.views !== null))
  )
    throw Error('缺少同月份的網站或影片流量。')
  return result
}
