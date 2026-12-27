import { useState } from 'react'
import type { Media } from '../model'

declare const __LEAN_ICONS__: Record<string, string>


const shortNames: Record<string, string> = {
  cna: '中央社', pts: '公視', udn: '聯合', setn: '三立',
  rti: '央廣', ltn: '自由', cts: '華視', tvbs: 'TVBS',
  ettoday: 'ET', nownews: '今日', ftnn: 'FTNN', storm: '風傳',
  newtalk: '新頭殼', ctwant: '周刊王', taipeitimes: 'TT', taiwanplus: 'TW+',
  tyenews: '桃園', matsu_news: '馬報', civilmedia: '公庫', anntw: '醒報',
}

/** Decorative only. The full accessible name always comes from the adjacent text. */
export function MediaMark({ media, news = false }: { media: Pick<Media, 'id' | 'name' | 'version'>; news?: boolean }) {
  const [failed, setFailed] = useState<string>()
  const id = media.id
  const local = Object.hasOwn(__LEAN_ICONS__, id) ? __LEAN_ICONS__[id] : undefined
  const path = '/media/' + encodeURIComponent(id) + '.png'
  const src = local ?? (media.version ? path + '?v=' + media.version : news ? path : undefined)
  const short = Object.hasOwn(shortNames, id) ? shortNames[id] : media.name.slice(0, 2)
  return (
    <span className="media-mark" aria-hidden="true" data-short={short} data-wide={short.length > 2 || undefined}>
      {src && failed !== src &&
        <img key={media.id} src={src} loading="lazy" alt="" draggable={false} onError={() => setFailed(src)} />}
    </span>
  )
}
