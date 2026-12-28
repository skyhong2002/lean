import { ALL_MEDIA } from '../catalog'
import type { Media } from '../model'
import type { Bundle } from './feeds'

export const bundle: Bundle = JSON.parse(document.getElementById('play-data')!.textContent!)
export const media = bundle.rows.map((row) => {
  const base = ALL_MEDIA.find((m) => m.id === row.id)!
  return {
    ...base,
    name: row.name,
    aliases: [...base.aliases, base.name, ...(base.id === 'udn' ? ['聯合報'] : [])],
  }
})
export function Logo({ media, size }: { media: Media; size: number }) {
  return (
    <img
      alt=""
      draggable={false}
      src={bundle.rows.find((m) => m.id === media.id)!.icon}
      width={size}
      height={size}
      className="pl-logo"
    />
  )
}

function searchKey(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '').replaceAll('臺', '台').toLowerCase()
}
export function matchesMedia(m: Media, query: string) {
  const term = searchKey(query)
  return !term || [m.name, m.id, ...m.aliases].some((s) => searchKey(s).includes(term))
}
