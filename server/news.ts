// https://tag.observe.tw/api/ — only expose titles, links, times and counts.
// In particular, never forward the liveboard's article text or camp assignments.
export type NewsArticle = {
  id: number
  media: string
  mediaTitle: string
  title: string
  url: string
  publishedAt: string
}
export type NewsEvent = { title: string; url: string; count: number | null; hours: number[]; articles: NewsArticle[] }
export type NewsFeed = {
  generatedAt: string
  waitMs?: number
  validFor: number
  articlesValidFor: number
  eventsValidFor: number
  articlesAvailable: boolean
  articles: NewsArticle[]
  eventHour: string | null
  events: NewsEvent[]
}

const minute = 60_000
const hour = 60 * minute
const freshness = 5 * minute

function record(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function recent(value: unknown, now: number, duration: number): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(value)) return false
  const age = now - Date.parse(value)
  return age >= 0 && age < duration && new Date(value).toISOString().slice(0,10) === value.slice(0,10)
}

function label(value: unknown, max: number): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= max
}

function articles(rows: unknown, now: number, limit: number): NewsArticle[] {
  if (!Array.isArray(rows)) return []
  const result: NewsArticle[] = []
  for (const row of rows.slice(0,limit)) {
    if (!record(row) || row.datePending) continue
    const {id,media,mediaTitle,title,url,publishedAt} = row
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 ||
        typeof media !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(media) ||
        !label(mediaTitle,80) || !label(title,500) || !recent(publishedAt,now,24*hour) ||
        typeof url !== 'string' || !/^https:\/\/[^/]/.test(url) || /[\s\\]/.test(url) || url.length > 4096) continue
    const link = URL.parse(url)
    if (!link || link.username || link.password || link.port ||
        !/\.[a-z][a-z0-9-]+$/i.test(link.hostname) || /\.(local|localhost|internal)$/.test(link.hostname)) continue
    if (result.some(a => a.id === id || a.url === link.href)) continue
    result.push({id,media,mediaTitle:mediaTitle.trim(),title:title.trim(),url:link.href,publishedAt})
  }
  return result.sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
}

function events(rows: unknown[], now: number): NewsEvent[] {
  const result: NewsEvent[] = []
  for (const row of rows.slice(0,10)) {
    if (!record(row) || !Array.isArray(row.major) || !row.major.length ||
        !row.major.every(tag => label(tag,80)) ||
        typeof row.href !== 'string' || !/^\/eve\/\d+\/$/.test(row.href)) continue
    const url = 'https://tag.observe.tw' + row.href
    if (result.some(e => e.url === url)) continue
    // day counts publication, hours counts collection (oldest hour first).
    const {day:count,hours} = record(row.counts) ? row.counts : {}
    result.push({
      title: row.major.slice(0,3).join(' · '), url,
      count: typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null,
      hours: Array.isArray(hours) && hours.length === 12 && hours.every(n => Number.isSafeInteger(n) && n >= 0) ? hours : [],
      articles: articles(row.articles,now,8),
    })
  }
  return result
}

// Cache only validated public fields. Each source has its own expiry.
function parseSources(board: unknown, scenes: unknown, now: number) {
  const news = record(board) && recent(board.generatedAt,now,freshness) && Array.isArray(board.articles)
    ? {time:Date.parse(board.generatedAt), rows:articles(board.articles,now,40)} : null
  const topics = record(scenes) && recent(scenes.generatedAt,now,freshness) &&
      recent(scenes.eventHour,now,3*hour) && Array.isArray(scenes.events)
    ? {time:Date.parse(scenes.generatedAt), hour:scenes.eventHour, rows:events(scenes.events,now)} : null
  return {news, topics}
}

function currentFeed({news,topics}:ReturnType<typeof parseSources>, now:number):NewsFeed {
  if (news && now >= news.time + freshness) news = null
  if (topics && (now >= topics.time + freshness || now >= Date.parse(topics.hour) + 3*hour)) topics = null
  if (!news && !topics) throw Error('News source unavailable')
  const articlesValidFor = news ? news.time + freshness - now : 0
  const eventsValidFor = topics ? Math.min(topics.time + freshness,Date.parse(topics.hour) + 3*hour) - now : 0
  return {
    generatedAt:new Date(news?.time ?? topics!.time).toISOString(),
    validFor:Math.min(articlesValidFor || Infinity,eventsValidFor || Infinity),
    articlesValidFor, eventsValidFor,
    articlesAvailable:!!news, articles:news?.rows ?? [],
    eventHour:topics?.hour ?? null, events:topics?.rows ?? [],
  }
}

export function newsFeed(board: unknown, scenes: unknown, now = Date.now()): NewsFeed {
  return currentFeed(parseSources(board,scenes,now),now)
}

export function loadNews(origin: string): () => Promise<NewsFeed> {
  // The liveboard's two endpoints return max-age=15 and max-age=60.
  // Share one request pair per minute, including across concurrent readers.
  let pending: Promise<ReturnType<typeof parseSources>> | undefined
  let expires = 0
  async function read(path: string): Promise<unknown> {
    try {
      const response = await fetch(new URL(path,origin), { redirect:'error',signal:AbortSignal.timeout(4500) })
      if (response.ok) return await response.json()
    } catch { /* Keep the other section usable when one endpoint fails. */ }
  }
  async function load() {
    const [board,scenes] = await Promise.all([read('/api/v1/liveboard'),read('/api/v1/liveboard/scenes')])
    return parseSources(board,scenes,Date.now())
  }
  return async () => {
    const started = performance.now()
    if (!pending || Date.now() >= expires) {
      expires = Date.now() + minute
      pending = load()
    }
    // Concurrent readers of one upstream request can have different waits.
    const sources = await pending
    const waitMs = Math.floor(performance.now() - started)
    return {...currentFeed(sources,Date.now()),waitMs}
  }
}
