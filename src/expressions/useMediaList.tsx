import { useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import type { Media } from '../model'

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '').replaceAll('臺','台')

export function filterMedia(media: readonly Media[], query: string) {
  const key = normalize(query)
  return key ? media.filter(m => [m.name, m.id, ...m.aliases].some(s => normalize(s).includes(key))) : media
}

// Filter the editing surface only. Counts and exports always use the full current roster.
export function useMediaList(media: readonly Media[], pageSize = media.length) {
  const [query, setQuery] = useState('')
  const [requested, setRequested] = useState(1)
  const matches = filterMedia(media, query)
  const pages = Math.ceil(matches.length / Math.max(1, pageSize))
  const page = Math.min(requested, Math.max(1, pages))
  const visible = matches.slice((page - 1) * pageSize, page * pageSize)
  const controls = (media.length > 8 || query) && <div className="media-filter">
    <label>
      <Search size={16} aria-hidden="true" />
      <input type="search" autoComplete="off" aria-label="搜尋媒體名稱或別名" placeholder="搜尋媒體名稱或別名"
        value={query} onChange={e => { setQuery(e.target.value); setRequested(1) }} />
    </label>
    {query && <button type="button" className="flow-link" onClick={() => { setQuery(''); setRequested(1) }}>清除搜尋</button>}
    <div className="media-pages">
      {pages > 1 && <button type="button" className="btn" aria-label="上一頁" disabled={page === 1}
        onClick={() => setRequested(page - 1)}><ChevronLeft size={16} /></button>}
      <span aria-live="polite">{matches.length ? (pages > 1 ? `第 ${page} / ${pages} 頁 · ` : '') + `${matches.length} 家` : '找不到符合的媒體'}</span>
      {pages > 1 && <button type="button" className="btn" aria-label="下一頁" disabled={page === pages}
        onClick={() => setRequested(page + 1)}><ChevronRight size={16} /></button>}
    </div>
  </div>
  return { visible, controls }
}
