export type Article = {
  title: string
  url: string
  publishedAt: string
  datePending: boolean
  entertainment?: boolean
  credit?: 'Yahoo即時新聞' | 'changed'
}
export type Reference = { articles: Article[]; fetchedAt: string }
export type Bundle = {
  traffic?: import('./posterTraffic').Traffic
  rounds?: import('./aiTypes').AiRound[]
  month: string
  ranked: string[]
  channels: Record<string, (import('../insights/rankedChannels').VideoLink & { id?: string })[]>
  rows: {
    id: string
    name: string
    icon: string
    wordmark?: string
    reference: Reference | null
    politics: Reference | null
    legislature?: Reference | null
    lawmaker?: Reference | null
  }[]
  fetchedAt: string
}

export async function references(id: string, keyword = ''): Promise<Reference> {
  const query = new URLSearchParams({ media: id, hours: '672', limit: '5' })
  if (keyword) query.set('q', keyword)
  const response = await fetch('https://tag.observe.tw/api/v1/articles?' + query, {
    signal: AbortSignal.timeout(9000),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok) throw Error('無法取得報導 ' + response.status)
  const data = await response.json()
  const articles = data.articles.flatMap((item: Article & { media: string; tags?: unknown }) => {
    const { title, url, publishedAt, datePending } = item
    if (
      item.media !== id ||
      typeof title !== 'string' ||
      typeof url !== 'string' ||
      !/^https?:\/\//i.test(url) ||
      !URL.canParse(url) ||
      !Number.isFinite(Date.parse(publishedAt))
    )
      return []
    const entertainment = Array.isArray(item.tags) && item.tags.includes('娛樂')
    return [
      {
        title,
        url,
        publishedAt,
        datePending: Boolean(datePending),
        ...(entertainment ? { entertainment: true } : {}),
      },
    ]
  })
  return { articles, fetchedAt: new Date().toISOString() }
}

export function inPeriod(data: Reference | undefined | null, period: string) {
  const [from, to] = period.replaceAll('/', '-').split(' – ')
  const start = Date.parse(from + 'T00:00:00+08:00')
  const end = Date.parse(to + 'T23:59:59.999+08:00')
  return (
    data?.articles.filter((a) => Date.parse(a.publishedAt) >= start && Date.parse(a.publishedAt) <= end) ?? []
  )
}
