import type { Bundle } from './feeds'

type Row = Bundle['rows'][number]
const groups = ['legislature', 'lawmaker', 'politics', 'reference'] as const
type Reports = Partial<Pick<Row, (typeof groups)[number]>>

async function request(id: string, q?: string): Promise<Reports> {
  const params = new URLSearchParams({ media: id })
  // An explicit empty query asks for recent stories without a topic.
  if (q !== undefined) params.set('q', q)
  const response = await fetch('/api/play/reports?' + params, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw Error('無法取得報導 ' + response.status)
  const result: Reports = await response.json()
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error('無效的報導資料')
  for (const name of groups) {
    const group = result[name]
    if (group && (!Array.isArray(group.articles) || !Number.isFinite(Date.parse(group.fetchedAt))))
      throw Error('無效的報導資料')
  }
  return result
}

// Keep the reader's search separate from the outlet's default list. Either
// request may finish first, and the same outlet can have multiple open views.
export async function searchReports(id: string, q: string) {
  const { reference } = await request(id, q)
  if (!reference) throw Error('無效的搜尋結果')
  return reference
}

type Status = 'loading' | 'ready' | 'error'

function createReports(row: Row) {
  const listeners = new Set<() => void>()
  let status: Status = 'loading'
  let expires = 0
  let pending: Promise<boolean> | undefined
  let previewTimer: ReturnType<typeof setTimeout> | undefined

  function publish(next: Status) {
    status = next
    for (const listener of listeners) listener()
  }

  function reload() {
    clearTimeout(previewTimer)
    previewTimer = undefined
    if (pending) return pending
    pending = request(row.id).then(
      (result) => {
        // A different preset (or an empty result) supersedes all old presets.
        for (const name of groups) row[name] = result[name] ?? null
        // Empty responses can reflect a temporary upstream quota limit.
        expires = Date.now() + (groups.some((name) => row[name]) ? 5 * 60_000 : 30_000)
        pending = undefined
        publish('ready')
        return true
      },
      () => {
        // Keep previous reports available. Manual retry bypasses the cooldown.
        expires = Date.now() + 30_000
        pending = undefined
        publish('error')
        return false
      },
    )
    publish('loading')
    return pending
  }

  return {
    status: () => status,
    reload,
    // Skip thumbnail requests for outlets the reader is just swiping past.
    // Opening the sheet still subscribes immediately to the same request.
    preview(listener: () => void) {
      listeners.add(listener)
      if (!pending && !previewTimer && Date.now() >= expires) previewTimer = setTimeout(reload, 600)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) {
          clearTimeout(previewTimer)
          previewTimer = undefined
        }
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      if (Date.now() >= expires) void reload()
      return () => listeners.delete(listener)
    },
  }
}

const sources = new WeakMap<Row, ReturnType<typeof createReports>>()

export function liveReports(row: Row) {
  let source = sources.get(row)
  if (!source) {
    source = createReports(row)
    sources.set(row, source)
  }
  return source
}
