// https://site.observe.tw/api/ — ranking within the news tag, by estimated
// Taiwan visits (millions). The source selects the reporting month and ranks
// before rounding. Do not re-sort ties or fill gaps with lower-ranked sites.
export type Ranking = {
  month: string
  fetchedAt: string
  sites: {
    rank: number
    domain: string
    name: string
    taiwanVisits: number | null
    taiwanBasis: string | null
  }[]
}

const minute = 60_000
const basis = new Set(['measured','manual','history','bound'])

function publicDomain(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value) &&
    !/\.(local|localhost|internal)$/.test(value)
}

function ranking(value: unknown, now: number): Ranking {
  if (!value || typeof value !== 'object') throw Error('Invalid ranking')
  const {month,topic,exclude,source,sites} = value as Record<string, unknown>
  const thisMonth = new Date(now + 8*60*minute).toISOString().slice(0,7).replace('-','')
  if (typeof month !== 'string' || !/^20\d\d(0[1-9]|1[0-2])$/.test(month) || month > thisMonth ||
      topic !== '新聞' || !Array.isArray(exclude) || exclude.length !== 1 || exclude[0] !== '非台灣' ||
      source !== null || !Array.isArray(sites) || sites.length < 30) throw Error('Invalid ranking scope')

  const domains = new Set<string>()
  const top = sites.slice(0,30).map((row,index) => {
    const {rank,domain,name,taiwanVisits,taiwanBasis,topics} = row ?? {}
    if (rank !== index + 1 || !publicDomain(domain) || domains.has(domain) ||
        typeof name !== 'string' || !name.trim() || name.length > 100 ||
        !Array.isArray(topics) || !topics.includes('新聞') || topics.includes('非台灣') ||
        (taiwanVisits !== null && (!Number.isFinite(taiwanVisits) || taiwanVisits < 0 || taiwanVisits > Number.MAX_SAFE_INTEGER)) ||
        (taiwanBasis !== null && !basis.has(taiwanBasis))) throw Error('Invalid ranked site')
    domains.add(domain)
    return {rank,domain,name:name.trim(),taiwanVisits,taiwanBasis}
  })
  return {month,fetchedAt:new Date(now).toISOString(),sites:top}
}

// Share a single in-flight request. Keep successful reads for one hour as
// recommended by the source. On failure, briefly back off without serving stale data.
export function loadRanking(request = fetch, now = Date.now): () => Promise<Ranking> {
  let pending: Promise<Ranking> | undefined
  let expires = 0
  async function read() {
    const url = new URL('https://site.observe.tw/api/v1/rankings')
    url.search = new URLSearchParams({topic:'新聞',exclude:'非台灣'}).toString()
    const response = await request(url,{redirect:'error',signal:AbortSignal.timeout(4500)})
    if (!response.ok) throw Error('Ranking source unavailable')
    return ranking(await response.json(),now())
  }
  return () => {
    if (!pending || now() >= expires) {
      expires = Infinity
      pending = read().then(result => {
        expires = now() + 60*minute
        return result
      }, error => {
        expires = now() + minute
        throw error
      })
    }
    return pending
  }
}
