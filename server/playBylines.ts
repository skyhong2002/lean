import { setTimeout as pause } from 'node:timers/promises'
import type { Reference } from '../src/play/feeds.ts'

// The news host also carries partner stories. Only a matching article byline
// identifies the credit. The publisher of the website is not the author.
export function yahooCredit(html: string, title: string) {
  const compact = (s: string) => s.replace(/\s/g, '')
  for (const match of html.matchAll(
    /<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const data = JSON.parse(match[1])
      if (data?.['@type'] !== 'NewsArticle' || typeof data.headline !== 'string') continue
      if (compact(data.headline) !== compact(title)) return 'changed'
      if (data.author?.['@type'] === 'Organization' && data.author.name === 'Yahoo即時新聞')
        return 'Yahoo即時新聞'
    } catch {
      // Ignore unrelated or malformed structured data.
    }
  }
  return undefined
}

// Only the local build checks the first at most five public links. No reader
// action causes the browser to contact Yahoo in the background.
export async function creditYahoo(source: Reference | null) {
  for (const article of source?.articles.slice(0, 5) ?? []) {
    const url = new URL(article.url)
    if (
      url.origin !== 'https://tw.news.yahoo.com' ||
      url.username ||
      url.password ||
      !url.pathname.endsWith('.html')
    )
      continue
    try {
      const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
      if (r.status === 301 || r.status === 308) {
        article.credit = 'changed'
        await r.body?.cancel()
      } else if (r.ok && r.headers.get('content-type')?.includes('text/html')) {
        article.credit = yahooCredit(await r.text(), article.title)
      }
    } catch {
      // Keep the source unverified when the publisher is unavailable.
    }
    await pause(1500)
  }
}
