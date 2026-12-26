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
export function MediaMark({ media }: { media: Media }) {
  const [failed, setFailed] = useState<string>()
  const src = __LEAN_ICONS__[media.id] ?? (media.version ? '/media/' + media.id + '.png?v=' + media.version : undefined)
  const short = shortNames[media.id] ?? media.name.slice(0, 2)
  return (
    <span className="media-mark" aria-hidden="true" data-short={short} data-wide={short.length > 2 || undefined}>
      {src && failed !== src &&
        <img key={media.id} src={src} loading="lazy" alt="" draggable={false} onError={() => setFailed(src)} />}
    </span>
  )
}
