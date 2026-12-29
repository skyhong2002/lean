import type { Media } from '../model'

export type ParallelHeadline = {
  media: string
  title: string
  url: string
  publishedAt: string
  shared: string[]
}
export type Article = {
  id?: number
  summary?: string
  excerpt?: { text: string; expiresAt: number }
  image?: string
  thumbnail?: string
  related?: ParallelHeadline[]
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

export function publicLink(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 4096 || !/^https?:\/\//i.test(raw)) return false
  const link = URL.parse(raw)
  return !!link && !link.username && !link.password && !link.port && /\.[a-z]{2,}$/i.test(link.hostname)
}

export function inScope(item: Media, a: Pick<Article, 'url' | 'title' | 'credit'>) {
  if (
    item.id === 'yahoo' &&
    (a.credit === 'changed' || URL.parse(a.url)?.hostname !== new URL(item.url).hostname)
  )
    return false
  const title = a.title.trim()
  if (
    item.scope.includes('自行採編') &&
    /^[【［「]?\s*(?:新聞稿|(?:共同|聯合)?聲明(?:稿)?|轉載|來稿照登|讀者來稿)\s*[：:｜|】］」》／/]/.test(
      title,
    )
  )
    return false
  return (
    !item.scope.includes('投書') ||
    !/^[【［「]?(?:自由廣場|民意論壇|(?:觀點|讀者|自由廣場|民意論壇|名家)?投書)\s*[：:｜|】］」》／/]/.test(
      title,
    )
  )
}

// A full stop inside a quotation is not necessarily the end of the quotation.
export function closedQuotes(text: string) {
  const ends: string[] = []
  for (const mark of text.match(/[「」『』“”]/gu) ?? []) {
    const i = '「『“'.indexOf(mark)
    if (i >= 0) ends.push('」』”'[i])
    else if (ends.pop() !== mark) return false
  }
  return !ends.length
}

// A period followed by a capital may belong to a title or an initialism.
// Avoid ending an excerpt at "the U.S." when the subject is the U.S. Senate.
export function abbreviated(prefix: string) {
  return /(?:^|[^a-z])(?:[a-z]|Mr|Mrs|Ms|Dr|Prof|Rev|Gen|Sen|Rep|Gov|St|Jr|Sr|Lt|Col|Capt|Hon|Pres|No|Inc|Co|Ltd)\.$/iu.test(
    prefix,
  )
}

// Some publishers truncate descriptions mid-sentence, including at a fixed byte limit.
export function reportSummary(title: string, raw?: string) {
  if (!raw) return
  const text = [...raw.trim()]
    .slice(0, 320)
    .join('')
    .split(/(?:https?:\/\/|訂閱頻道|歡迎訂閱|別忘記訂閱|開啟小鈴鐺|更多影音|追蹤我們|▶|✔️)/iu)[0]
    .replace(/(?:\.{2,}|…+|\uFFFD+)\s*$/u, '')
    .trim()
  // Preserve only a contiguous excerpt ending at a sentence boundary.
  const ends = [...text.matchAll(/(?:[。！？]+|[.!?](?=[”"’]?(?:\s|$)))[」』”"’]*/gu)]
  for (const end of ends.reverse()) {
    const complete = text.slice(0, end.index + end[0].length)
    if (complete.length < 26 || title.includes(complete)) return
    if (end[0] === '.' && abbreviated(complete)) continue
    if (closedQuotes(complete)) return complete
  }
}

export async function references(
  id: string,
  keyword = '',
  limit = 5,
  signal = AbortSignal.timeout(9000),
): Promise<Reference> {
  const query = new URLSearchParams({ media: id, hours: '672', limit: String(limit) })
  if (keyword) query.set('q', keyword)
  const response = await fetch('https://tag.observe.tw/api/v1/articles?' + query, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok) throw Error('無法取得報導 ' + response.status)
  const data = await response.json()
  const articles = data.articles.flatMap(
    (item: (Article & { media: string; tags?: unknown; summarySource?: unknown }) | null) => {
      if (!item) return []
      const { title, url, publishedAt, datePending } = item
      if (
        item.media !== id ||
        typeof title !== 'string' ||
        typeof url !== 'string' ||
        !publicLink(url) ||
        typeof publishedAt !== 'string' ||
        !Number.isFinite(Date.parse(publishedAt))
      )
        return []
      const entertainment = Array.isArray(item.tags) && item.tags.includes('娛樂')
      return [
        {
          ...(Number.isSafeInteger(item.id) && item.id! > 0 ? { id: item.id } : {}),
          ...(typeof item.summary === 'string' &&
          typeof item.summarySource === 'string' &&
          item.summarySource.startsWith('meta:') &&
          item.summary.trim() !== title.trim()
            ? { summary: reportSummary(title, item.summary) }
            : {}),
          ...(publicLink(item.image) ? { image: item.image } : {}),
          title,
          url,
          publishedAt,
          datePending: Boolean(datePending),
          ...(entertainment ? { entertainment: true } : {}),
        },
      ]
    },
  )
  return { articles, fetchedAt: new Date().toISOString() }
}

export function within(value: string, period: string) {
  const [from, to] = period.replaceAll('/', '-').split(' – ')
  const start = Date.parse(from + 'T00:00:00+08:00')
  const end = Date.parse(to + 'T23:59:59.999+08:00')
  const time = Date.parse(value)
  return time >= start && time <= end
}
export function inPeriod(data: Reference | undefined | null, period: string) {
  return data?.articles.filter((a) => within(a.publishedAt, period)) ?? []
}

// Prefer explicit civic topics in the headline over incidental matches
// in tags and descriptions. Use only one source query for each list.
// No party names, people, or inferred positions are used to select stories.
export const civicHeadline =
  /立法院|立院|立委|國會|黨團|預算|修法|法案|三讀|朝野|政院|行政院|總統|選舉|大選|補選|議會|議長|選民|民調|政黨|執政|在野|政策|內閣|政見/

// Overlapping phrases suggest similar subject matter, never a verified event.
// Ignore common editorial prefixes and institutional terms in the default search.
export function specificWords(title: string) {
  return title
    .normalize('NFKC')
    .replace(
      /快新聞|快訊|即時新聞|辦公室|記者會|立法院?|立院|立委|行政院|總統府?|民進黨|(?:中國)?國民黨|(?:台灣|臺灣)?民眾黨|民主進步黨|台灣|臺灣|國會|朝野|黨團|今天|今日|昨天|昨日|明天|明年|今年|去年|(?:\d+年)?\d+月(?:\d+日)?|\d{4}年/g,
      ' ',
    )
}

// Display only. The server has already decided which reports may be compared.
export function commonHeadlineTerm(
  title: string,
  related: readonly Pick<ParallelHeadline, 'title' | 'shared'>[],
) {
  if (!related.length) return
  const titles = [title, ...related.map((r) => r.title)]
  const words = titles.map(specificWords)
  const shared = [...new Set(related.flatMap((r) => r.shared))]
  // A tag can be missing from one outlet's metadata. Require the exact text
  // in every visible headline, even when normalization would yield a match.
  const common = (term: string) => titles.every((text, i) => text.includes(term) && words[i].includes(term))
  const topic = shared
    .filter(
      (term) =>
        term.length >= 3 &&
        /[\p{Script=Han}\d]/u.test(term) &&
        /\p{L}/u.test(term) &&
        !/^(?:公聽會|總質詢|委員會|(?:農曆)?年[前後]|春節[前後])$/.test(term) &&
        common(term),
    )
    .sort((a, b) => b.length - a.length)[0]
  if (topic || related.length < 2) return topic

  // A short prefix can survive variants such as 「普發1萬」 and 「普發現金1萬」.
  // Only accept two tagged variants followed by the same amount. Never
  // guess a two-character subject from unrelated fragments of headlines.
  for (const tag of shared) {
    const match = /^(\p{Script=Han}{2})(\d+[萬億])元?$/u.exec(tag.normalize('NFKC'))
    if (!match) continue
    const [, prefix, amount] = match
    if (!common(prefix) || !words.some((text) => text.includes(prefix + amount))) continue
    for (const variant of shared) {
      if (!variant.startsWith(prefix) || !/^\p{Script=Han}{4,}$/u.test(variant)) continue
      if (
        words.some((text) => text.includes(variant + amount)) &&
        words.every((text) => text.includes(prefix + amount) || text.includes(variant + amount))
      )
        return prefix
    }
  }
}

function headlineTerms(title: string) {
  const chunks = specificWords(title).match(/[\p{Script=Han}]+/gu) ?? []
  return chunks.flatMap((word) => Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2)))
}

export function similarTopics(a: string, b: string) {
  const other = new Set(headlineTerms(b))
  return new Set(headlineTerms(a).filter((term) => other.has(term))).size >= 2
}

export function variedReports(choices: Article[]) {
  const articles: Article[] = []
  for (const candidate of choices) {
    if (!articles.some((a) => similarTopics(a.title, candidate.title))) articles.push(candidate)
    if (articles.length === 3) break
  }
  return articles
}
