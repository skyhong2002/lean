import { posterChannels } from './playChannels.ts'
import { readTraffic } from './liveTraffic.ts'
import type { directory } from './media.ts'
import type { Roster } from './roster.ts'
import type { Bundle } from '../src/play/feeds.ts'

// Keep a reader's deck in a stable order for the session. A ranking failure
// should not hide eligible catalog outlets or substitute last month's shares.
export async function playDirectory(
  catalog: ReturnType<typeof directory>,
  ranking?: Roster,
  trafficFile?: string,
): Promise<Bundle> {
  const byId = new Map(catalog.media.map((row) => [row.id, row]))
  const month = ranking?.month ?? ''
  const ranked = ranking?.sites.flatMap(({ tagId }) => (tagId && byId.has(tagId) ? [tagId] : [])) ?? []
  const ids = [...new Set([...ranked, ...byId.keys()])]
  if (ranked.length >= 4 && ids[0] === 'yahoo') ids.splice(3, 0, ids.shift()!)
  const traffic = month && trafficFile ? await readTraffic(trafficFile).catch(() => undefined) : undefined
  const period = month.slice(0, 4) + '.' + month.slice(4)
  return {
    ranked,
    month,
    channels: posterChannels(ranked),
    fetchedAt: catalog.fetchedAt,
    traffic: traffic?.sites.period === period && traffic.youtube.period === period ? traffic : undefined,
    rows: ids.map((id) => {
      const { name, version } = byId.get(id)!
      return {
        id,
        name,
        icon: '/media/' + id + '.png' + (version ? '?v=' + version : ''),
        reference: null,
        politics: null,
      }
    }),
  }
}
