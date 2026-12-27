export type VideoReference = {
  youtubeId: string
  title: string
  id?: string
  note?: string
  referenceOnly?: boolean
}

// Optional, manually checked links only. Never send the source objects, a
// configurable destination URL, article text, or any participant fields.
export function videoReferences(value: unknown): VideoReference[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 32) throw Error('Invalid reference list')
  const seen = new Set<string>()
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object') throw Error('Invalid reference')
    const { youtubeId, title, id, note, referenceOnly } = entry
    if (
      typeof youtubeId !== 'string' ||
      !/^UC[\w-]{22}$/.test(youtubeId) ||
      seen.has(youtubeId) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 120 ||
      (id !== undefined && (typeof id !== 'string' || !/^[1-9]\d{0,11}$/.test(id))) ||
      (note !== undefined && (typeof note !== 'string' || note.length > 300)) ||
      (referenceOnly !== undefined && typeof referenceOnly !== 'boolean')
    )
      throw Error('Invalid reference')
    seen.add(youtubeId)
    const link: VideoReference = { youtubeId, title }
    if (id) link.id = id
    if (note) link.note = note
    if (referenceOnly) link.referenceOnly = true
    return link
  })
}
