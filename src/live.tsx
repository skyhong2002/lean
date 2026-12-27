import { createContext, useContext, useEffect, useState } from 'react'
import { ALL_MEDIA, MEDIA } from './catalog'
import type { directory } from '../server/media'

type Feed = ReturnType<typeof directory> & {validFor:number}
const local = location.protocol === 'file:' || ['127.0.0.1','localhost','[::1]'].includes(location.hostname)

function readCatalog(data: Feed) {
  if (!Number.isFinite(Date.parse(data.generatedAt)) ||
      ![data.last24h, data.publishingMedia24h].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error()
  const rows = new Map(data.media.map(row => [row.id, row]))
  const catalog = new Map(ALL_MEDIA.map(item => [item.id,item]))
  const ordered = data.ranking ? data.media.map(row=>catalog.get(row.id)) : ALL_MEDIA
  const media = ordered.flatMap(item => {
    if (!item) return []
    const row = rows.get(item.id)
    if (!row?.name) return []
    const aliases = [...new Set([item.name,...item.aliases])].filter(alias => alias !== row.name)
    return [{...item, name:row.name,version:row.version, aliases}]
  })
  if (!media.length) throw Error()
  return media
}

export function useDirectory(enabled: boolean) {
  const live = !local || enabled
  const [feed,setFeed] = useState<{data:Feed; media:ReturnType<typeof readCatalog>}>()
  const [expired,setExpired] = useState(false)
  const [error,setError] = useState(false)
  const [attempt,retry] = useState(0)
  useEffect(() => {
    if (!live) return
    let active = true
    let busy = false
    let expiry: number | undefined
    function unavailable() {
      if (!active) return
      setFeed(undefined)
      setError(true)
    }
    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      try {
        const start = performance.now()
        const res = await fetch('/api/media',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6500)})
        if (!res.ok) throw Error()
        const data: Feed = await res.json()
        const media = readCatalog(data)
        if (!active) return
        const remaining = data.validFor - (performance.now() - start)
        if (!Number.isFinite(remaining) || remaining <= 0) throw Error()
        clearTimeout(expiry)
        setExpired(false)
        expiry = window.setTimeout(() => { setExpired(true); unavailable() },remaining)
        setFeed(prev => ({data,media:prev && JSON.stringify(prev.media) === JSON.stringify(media) ? prev.media : media}))
        setError(false)
      } catch {
        unavailable()
      } finally { busy = false }
    }
    void refresh()
    const timer = window.setInterval(refresh,60000)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      active = false
      clearInterval(timer)
      clearTimeout(expiry)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[live,attempt])
  return {
    media: live ? feed?.media ?? [] : MEDIA,
    data: live ? feed?.data : undefined, live, error, expired,
    retry: () => { setError(false); retry(n => n + 1) },
  }
}

export const Directory = createContext<ReturnType<typeof useDirectory> | null>(null)
export function useMedia() { return useContext(Directory)! }

export function DirectoryStatus() {
  const {error,retry} = useMedia()
  return <div className="directory-status" role="status">
    {error ? <>暫時無法取得新文易數的最新資料或網站雷達排行。<button className="btn" onClick={retry}>重新讀取</button></> : '正在核對網站雷達與新文易數的媒體資料…'}
  </div>
}
