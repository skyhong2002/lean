import { checkedBody } from './fullText.ts'
import { abbreviated, closedQuotes, type Article } from '../src/play/feeds.ts'

// Publisher feeds sometimes include divider rules and subscription blocks as paragraphs.
export function readableExcerpt(text: string) {
  return (
    (text.match(/\p{L}/gu)?.length ?? 0) >= 10 &&
    closedQuotes(text) &&
    !/[（(《【][^）)》】]*$/u.test(text) &&
    (text.match(/"/g)?.length ?? 0) % 2 === 0 &&
    !/https?:|歡迎訂閱|訂閱頻道|開啟小鈴鐺|追蹤我們/iu.test(text)
  )
}

export function shortPassage(line: string) {
  const part = Array.from(line).slice(0, 78).join('')
  for (const end of part.matchAll(/(?:[。！？!?]+|(?<!\.)\.(?=["”]?\s+\p{Lu}))[」』”"]*/gu)) {
    const text = part.slice(0, end.index + end[0].length)
    if (end[0] === '.' && abbreviated(text)) continue
    if (text.length >= 20 && readableExcerpt(text)) return text
  }
  // Older snapshots marked a hard cut with an ellipsis. Only an intact
  // paragraph can end without punctuation, even if it fits the limit.
  if (part === line && !/(?:…|\.{2,})\s*$/u.test(line) && readableExcerpt(part)) return part

  // Keep a verbatim prefix through the last usable clause. A comma after
  // a digit may be part of a price or date, including at the cutoff.
  const clauses = [...part.matchAll(/(?<!\p{N})[，,]|[；;]/gu)]
  // Prefer the opening statement if the next claim depends on a condition.
  const condition = /如果|若(?!干)|除非/u
  if (!condition.test(part)) clauses.reverse()
  for (const end of clauses) {
    const text = part.slice(0, end.index).trimEnd()
    if (text.length < 20) continue
    const last = text.split(/[，,；;]/u).at(-1)!
    if (condition.test(last) || /^經.+後$|希望透過|(?:表示|指出|強調)$/u.test(last)) continue
    if (readableExcerpt(text)) return text
  }
}

// Only copy a short, contiguous passage after matching the original article.
// Keep full text out of both the reference snapshot and the play bundle.
export async function reportExcerpt(media: string, a: Article) {
  const publishedAt = Date.parse(a.publishedAt)
  if (!a.id || a.summary || a.datePending || publishedAt + 604800000 <= Date.now()) return
  const response = await fetch('https://tag.observe.tw/api/v1/articles/' + a.id + '/content', {
    signal: AbortSignal.timeout(9000),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  })
  if (!response.ok) return
  const { body, expiresAt } = checkedBody(
    { tagId: a.id, source: 'tag:' + media, url: a.url, excerpt: a.title, publishedAt },
    await response.json(),
    Date.now(),
  )
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.length < 32 || line === a.title || line.includes('http')) continue
    const text = shortPassage(line)
    if (text) return { text, expiresAt }
  }
}
