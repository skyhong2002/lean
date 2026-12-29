import { shortPassage } from './reportExcerpt.ts'
import { existsSync, readFileSync } from 'node:fs'
import { abbreviated, publicLink, type Bundle, type Reference } from '../src/play/feeds.ts'
import { comparisonTerm, reportQueries } from './reportMetadata.ts'

export { comparisonTerm } from './reportMetadata.ts'

type Coverage = { base: string; rows: Record<string, Record<string, Reference>> }
type Photos = Record<string, { url: string; image: string; thumbnail: string }>

// Coverage is an optional local overlay. Never use it for full-text AI provenance.
export function attachCoverage(bundle: Bundle, coverage: Coverage, photos: Photos) {
  if (coverage.base !== bundle.fetchedAt) return
  for (const row of bundle.rows) {
    for (const [q, key] of Object.entries(reportQueries)) {
      const group = coverage.rows[row.id]?.[q]
      if (
        !group?.articles.length ||
        !(Date.parse(group.fetchedAt) >= Date.parse(row[key]?.fetchedAt ?? bundle.fetchedAt))
      )
        continue
      const articles = group.articles
        .filter((a) => publicLink(a.url))
        .map((a) => {
          const { image, thumbnail: _, related, excerpt, ...plain } = a
          const photo = a.id && photos[a.id]
          const thumbnail =
            photo &&
            image &&
            photo.image === image &&
            photo.url === a.url &&
            /^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(photo.thumbnail)
              ? photo.thumbnail
              : undefined
          const text =
            excerpt &&
            // Old excerpts may stop at a title or initialism. The missing
            // continuation cannot be recovered from a cached fragment.
            !abbreviated(excerpt.text.trimEnd()) &&
            excerpt.expiresAt > Date.now() &&
            excerpt.expiresAt <= Date.parse(a.publishedAt) + 604800000
              ? shortPassage(excerpt.text)
              : undefined
          return {
            ...plain,
            excerpt: text && excerpt ? { text, expiresAt: excerpt.expiresAt } : undefined,
            image: publicLink(image) ? image : undefined,
            thumbnail,
            related: related
              ?.filter(
                (m) =>
                  m.media !== row.id &&
                  publicLink(m.url) &&
                  bundle.rows.some((o) => o.id === m.media) &&
                  comparisonTerm(a.title, m),
              )
              .sort(
                (l, r) =>
                  Math.abs(Date.parse(a.publishedAt) - Date.parse(l.publishedAt)) -
                  Math.abs(Date.parse(a.publishedAt) - Date.parse(r.publishedAt)),
              ),
          }
        })
      if (articles.length) row[key] = { fetchedAt: group.fetchedAt, articles }
    }
  }
}
export function loadCoverage(bundle: Bundle) {
  const path = 'private/play-coverage.json'
  const photos = 'private/play-photos.json'
  if (existsSync(path))
    attachCoverage(
      bundle,
      JSON.parse(readFileSync(path, 'utf8')),
      existsSync(photos) ? JSON.parse(readFileSync(photos, 'utf8')) : {},
    )
}
