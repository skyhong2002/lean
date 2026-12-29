import { ALL_MEDIA } from '../src/catalog.ts'
import {
  civicHeadline,
  inScope,
  publicLink,
  similarTopics,
  specificWords,
  type Article,
  type ParallelHeadline,
} from '../src/play/feeds.ts'

export const reportQueries = {
  立院: 'legislature',
  立委: 'lawmaker',
  政治: 'politics',
  '': 'reference',
} as const

export function reportCandidates(articles: Article[], q: string) {
  // Keep direct civic matches first, then other civic headlines. Leave the API order intact within each set.
  const rank = (a: Article) => (q && civicHeadline.test(a.title) ? (a.title.includes(q) ? 2 : 1) : 0)
  return articles
    .filter((a) => !a.entertainment)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 5)
}

// Require corroboration for short terms. Time words or country names alone are weak evidence.
export function comparisonTerm(title: string, other: ParallelHeadline) {
  const outlet = ALL_MEDIA.find((m) => m.id === other.media)
  if (!outlet || !inScope(outlet, other) || new Set(other.shared).size < 2) return
  const opinion = /快評|社論|投書|自由廣場|民意論壇|新聞稿|研究報告|讀者來稿/
  if (opinion.test(title) || opinion.test(other.title)) return
  const stages = title.match(/初審|二讀|三讀|公聽會/g)
  if (stages && !stages.some((stage) => other.title.includes(stage))) return
  const main = specificWords(title)
  const second = specificWords(other.title)
  return other.shared.find(
    (term) =>
      term.length >= 3 &&
      !/^\d+$/.test(term) &&
      /[\p{Script=Han}\d]/u.test(term) &&
      main.includes(term) &&
      second.includes(term) &&
      (term.length >= 4 || similarTopics(main.replaceAll(term, ' '), second.replaceAll(term, ' '))),
  )
}

export async function relatedReports(id: string, a: Article, signal = AbortSignal.timeout(8500)) {
  if (!a.id || !Number.isSafeInteger(a.id) || a.id < 1) return []
  try {
    const result = await fetch('https://tag.observe.tw/api/v1/articles/' + a.id + '/related', {
      signal,
      credentials: 'omit',
      redirect: 'error',
    })
    if (!result.ok) return []
    const { articleId, otherMedia } = await result.json()
    if (articleId !== a.id || !Array.isArray(otherMedia)) return []
    const matches: ParallelHeadline[] = []
    for (const r of otherMedia) {
      if (
        !r ||
        typeof r.title !== 'string' ||
        !r.title.trim() ||
        r.title.length > 500 ||
        r.title.trim() === a.title.trim() ||
        !publicLink(r.url) ||
        a.url === r.url ||
        r.media === id ||
        !Array.isArray(r.sharedTags) ||
        typeof r.publishedAt !== 'string' ||
        !Number.isFinite(Date.parse(r.publishedAt)) ||
        Math.abs(Date.parse(r.publishedAt) - Date.parse(a.publishedAt)) > 3 * 86400000
      )
        continue
      if (matches.some((m) => m.media === r.media || m.url === r.url || m.title === r.title)) continue
      const shared: string[] = r.sharedTags.filter(
        (t: unknown) => typeof t === 'string' && t.length >= 2 && t.length <= 24,
      )
      const match = {
        media: r.media,
        title: r.title,
        url: r.url,
        publishedAt: r.publishedAt,
        shared: shared.slice(0, 6),
      }
      if (comparisonTerm(a.title, match)) matches.push(match)
      if (matches.length === 3) break
    }
    return matches
  } catch {
    // The source report remains usable if the comparison endpoint fails.
    return []
  }
}
