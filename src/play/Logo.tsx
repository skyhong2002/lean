import { useState } from 'react'
import { ALL_MEDIA } from '../catalog'
import type { Media } from '../model'
import type { Bundle } from './feeds'

declare const __LEAN_WORDMARKS__: string[]

async function loadDeck(): Promise<Bundle> {
  try {
    const response = await fetch('/api/play', {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw Error()
    const data: Bundle = await response.json()
    if (
      !Array.isArray(data.rows) ||
      !data.rows.length ||
      !data.rows.every(
        ({ id, name }) => typeof name === 'string' && name.trim() && ALL_MEDIA.some((m) => m.id === id),
      ) ||
      new Set(data.rows.map((row) => row.id)).size !== data.rows.length
    )
      throw Error()
    // Optional ranking and channel data must not block playing or withdrawal.
    if (!Array.isArray(data.ranked)) data.ranked = []
    if (!data.ranked.length || typeof data.month !== 'string' || !/^\d{6}$/.test(data.month)) data.month = ''
    if (!data.channels || typeof data.channels !== 'object') data.channels = {}
    for (const row of data.rows) {
      const channels = data.channels[row.id]
      if (!Array.isArray(channels) || channels.some((c) => typeof c?.title !== 'string' || !c.youtubeId))
        delete data.channels[row.id]
      if (__LEAN_WORDMARKS__.includes(row.id + '.png')) row.wordmark = '/marks/' + row.id + '.png'
    }
    return data
  } catch {
    return { rows: [], ranked: [], channels: {}, month: '', fetchedAt: '' }
  }
}

export const bundle: Bundle =
  import.meta.env.MODE === 'production-play'
    ? await loadDeck()
    : JSON.parse(document.getElementById('play-data')!.textContent!)
export const media = bundle.rows.map((row) => {
  const base = ALL_MEDIA.find((m) => m.id === row.id)!
  return {
    ...base,
    name: row.name,
    aliases: [...base.aliases, base.name, ...(base.id === 'udn' ? ['聯合報'] : [])],
  }
})
export function Logo({ media, size }: { media: Media; size: number }) {
  const [missing, fail] = useState<string>()
  if (missing === media.id)
    return (
      <span
        aria-hidden
        className="pl-logo pl-initial"
        style={{ width: size, height: size, fontSize: Math.min(30, size * 0.44) }}
      >
        {Array.from(media.name)[0]}
      </span>
    )
  return (
    <img
      onError={() => fail(media.id)}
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
