import { normalizeLink } from './links.ts'

type Selection = { source: string, topic: string, proposition: string, selection: string }
export type SpectrumScope = Selection & { start: number, end: number }

const labels = {
  support: '支持', oppose: '反對', mixed: '混合', neutral: '中立', unknown: '未知',
}

export type SpectrumArticle = Selection & {
  approved: boolean
  medium: string
  url: string
  publishedAt: number
  stance: keyof typeof labels
  basis: string
}

type Evidence = Pick<SpectrumArticle, 'url' | 'publishedAt' | 'stance' | 'basis'>

// 時間為 Unix 毫秒，含起點、不含終點。只接收經審核可公開的文章連結和分類理由。
export function articleSpectrum(records: readonly SpectrumArticle[], scope: SpectrumScope) {
  const { source, topic, proposition, selection, start, end } = scope
  if (![source, topic, proposition, selection].every(value => value.trim())
    || ![start, end].every(Number.isSafeInteger) || start >= end) {
    throw new RangeError('請指定來源、議題、命題、選材規則和有效時段。')
  }

  const media = new Map<string, Map<string, Evidence>>()
  for (const record of records) {
    const { medium, publishedAt, stance, basis } = record
    if (record.approved !== true || record.source !== source || record.topic !== topic
      || record.proposition !== proposition || record.selection !== selection
      || !Number.isSafeInteger(publishedAt) || publishedAt < start || publishedAt >= end
      || !medium.trim() || !basis.trim() || !Object.hasOwn(labels, stance)) continue
    const url = normalizeLink(record.url)
    if (!url) continue
    const articles = media.get(medium) ?? new Map<string, Evidence>()
    const previous = articles.get(url)
    if (!previous) articles.set(url, { url, publishedAt, stance, basis })
    else if (previous.stance !== stance) {
      previous.stance = 'unknown'
      previous.basis = '同一網址有不同判讀，列為未知。'
    }
    media.set(medium, articles)
  }

  const rows = Array.from(media, ([medium, articles]) => {
    const evidence = Array.from(articles.values(), item => ({ ...item, label: labels[item.stance] }))
    const support = evidence.filter(item => item.stance === 'support').length
    const unknown = evidence.filter(item => item.stance === 'unknown').length
    const total = evidence.length
    const classified = total - unknown
    return {
      medium, total, support, classified, unknown, evidence,
      supportPercent: classified ? support * 100 / classified : null,
      unknownPercent: unknown * 100 / total,
    }
  })

  const columns = {
    medium: '媒體', total: '文章總數（則）', support: '支持（則）', classified: '可判讀（則）',
    supportPercent: '支持占可判讀文章（%）', unknown: '未知（則）', unknownPercent: '未知占全部文章（%）',
    evidence: '原文與判讀依據',
  }
  return {
    scope: { source, topic, proposition, selection, start, end },
    axes: { x: columns.supportPercent, y: columns.total },
    columns,
    rows,
    points: rows.flatMap(({ medium, supportPercent, total }) =>
      supportPercent === null ? [] : [{ medium, x: supportPercent, y: total }]),
    note: '同一媒體同網址計一則。混合與中立計入可判讀文章。全部未知的媒體只列表，不標點。',
    message: rows.length ? null : '此範圍尚無經核准的文章資料。',
  }
}
