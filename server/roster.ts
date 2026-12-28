import { createHash } from 'node:crypto'
import { ALL_MEDIA } from '../src/catalog.ts'
import { rankedChannels, youtubeOnly } from '../src/insights/rankedChannels.ts'
import type { Ranking } from './ranking.ts'

// Exact site identities only. A parent domain never implies that all of its
// newsrooms, subdomains or sister channels belong to the same ballot.
const sites = new Map(ALL_MEDIA.map(item => {
  const domain = new URL(item.url).hostname.replace(/^www\./,'')
  return [domain, item]
}))
for (const [domain, subdomain] of [
  ['ltn.com.tw','news.ltn.com.tw'], ['tvbs.com.tw','news.tvbs.com.tw'],
  ['ebc.net.tw','news.ebc.net.tw'], ['nextapple.com','news.nextapple.com'],
]) sites.set(domain,sites.get(subdomain)!)

// A local play build can include newly checked sources ahead of a server release.
export function playChannels(ids: string[]) {
  const entries = Object.entries(rankedChannels).flatMap(([domain, channels]) => {
    const id = sites.get(domain)?.id
    if (!id || !ids.includes(id)) return []
    const direct = youtubeOnly[domain]
    return [[id, direct ? [...channels, direct] : channels] as const]
  })
  return Object.fromEntries(entries)
}

type Source = { media: string; tagDomains?: string[]; sourceKind?: string }
export function matchSources(ranking: Ranking, sources: Source[]) {
  const matches = ranking.sites.map(site => {
    const item = sites.get(site.domain)
    const domains = site.domain === 'nextapple.com' ? ['news.nextapple.com','tw.nextapple.com'] : [site.domain]
    const rows = item ? sources.filter(row => row?.media === item.id) : []
    const exact = rows.length === 1 && rows[0].sourceKind === 'publisher' && Array.isArray(rows[0].tagDomains)
      && domains.some(domain => rows[0].tagDomains!.includes(domain))
    return { ...site, tagId: exact && item ? item.id : null, scope: item?.scope ?? null,
      channels: rankedChannels[site.domain] ?? [], directChannel: youtubeOnly[site.domain] }
  })
  // Two ranked domains for the same brand require a fresh editorial check.
  const mapped = matches.map(site => site.tagId && matches.some(other => other !== site && other.tagId === site.tagId)
    ? { ...site, tagId:null } : site)
  const identities = mapped.map(({domain,tagId,scope,channels,directChannel}) =>
    [domain,tagId,scope,channels.map(c=>[c.id,c.youtubeId,!!c.referenceOnly]),directChannel?.youtubeId])
  const digest = createHash('sha256').update(JSON.stringify(identities)).digest('hex').slice(0,16)
  return { ...ranking, version:'news-tw-' + ranking.month + '-' + digest,
    topic:'新聞', exclude:['非台灣'], unit:'million-taiwan-visits', channelsCheckedOn:'2026-12-28', sites:mapped }
}

export type Roster = ReturnType<typeof matchSources>
