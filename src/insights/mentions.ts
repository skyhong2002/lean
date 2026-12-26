import { indexLinks, type LinkObservation } from './links.ts'

type Source = LinkObservation['source']
type Kind = 'person' | 'event' | 'policy'

// 同名異人使用不同 id，同一對象的別名共用 id。證據只記錄可公開的出處位置。
type Mention = { id: string, name: string, kind: Kind, evidence: string }
export interface TopicAnnotation {
  linkId: string // indexLinks 的 canonical
  source: Source
  approved: boolean
  matches: readonly Mention[]
  corrected?: readonly Mention[] // 人工覆核後完整替換，空陣列表示移除所有錯配。
}

type Entry = {
  linkId: string
  source: Source
  observations: ReturnType<typeof indexLinks>['groups'][number]['observations']
  corrected: boolean
  evidence: string[]
}
type Topic = Omit<Mention, 'evidence'> & { entries: Entry[] }

export function indexMentions(
  links: readonly LinkObservation[], annotations: readonly TopicAnnotation[],
  filter: { source?: Source, kind?: Kind } = {},
) {
  const originals = new Map(indexLinks(links).groups.map(group => [group.canonical, group.observations]))
  const topics = new Map<string, Topic>()
  const seen = new Set<string>()
  for (const { linkId, source, approved, matches, corrected } of annotations) {
    if (approved !== true || (filter.source && source !== filter.source)) continue
    const observations = originals.get(linkId)?.filter(row => row.source === source)
    if (!observations?.length) continue
    const key = source + ':' + linkId
    if (seen.has(key)) throw new Error('同一來源條目只能有一份核准的標註。')
    seen.add(key)

    const entries = new Map<string, Entry>()
    for (const { id, name, kind, evidence } of corrected ?? matches) {
      if (!id.trim() || !name.trim() || !evidence.trim() || !['person', 'event', 'policy'].includes(kind)) continue
      if (filter.kind && kind !== filter.kind) continue
      const topic: Topic = topics.get(id) ?? { id, name, kind, entries: [] }
      if (topic.kind !== kind || topic.name !== name) throw new Error('請核對標註對象的代碼、正式名稱及分類。')
      let entry = entries.get(id)
      if (!entry) {
        entry = { linkId, source, observations, corrected: corrected !== undefined, evidence: [] }
        entries.set(id, entry)
        topic.entries.push(entry)
        topics.set(id, topic)
      }
      if (!entry.evidence.includes(evidence)) entry.evidence.push(evidence)
    }
  }
  return {
    topics: Array.from(topics.values(), topic => ({ ...topic, count: topic.entries.length })),
    scope: '每個對象在同一來源類型的同一條目只計一次。提及不代表支持或批評。',
    message: topics.size ? null : '此範圍暫無已核准且附證據的主題標註。',
  }
}
