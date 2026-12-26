import { answerLabels, type Answers, type Media } from './model'
import type { CardRow } from './card'

export function selectedRows(media: readonly Media[], answers: Answers, selected: ReadonlySet<string>): CardRow[] {
  return media.flatMap(({ id, name }) => {
    if (!selected.has(id)) return []
    const labels = answerLabels(answers[id])
    return labels.length ? [{ name, labels }] : []
  })
}

// Strip query, fragment, credentials and any route beyond the configured app root.
export function entryUrl(href: string, base = import.meta.env.BASE_URL) {
  const { origin, protocol } = new URL(href)
  if (protocol !== 'http:' && protocol !== 'https:') return ''
  return origin + new URL(base, origin).pathname
}

export function nativePayload(file: File | null, text: string, url: string, canShare?: (data: ShareData) => boolean): ShareData {
  const link = url ? { url } : {}
  if (file && canShare) {
    const attachment = { files: [file], text: url ? '我眼中的媒體｜換你試試' : '我眼中的媒體', ...link }
    try {
      if (canShare(attachment)) return attachment
    } catch {
      // Some mobile webviews reject checking file support.
    }
  }
  return { text, ...link }
}
