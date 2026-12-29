import { useState } from 'react'
import { surveyRound } from './outletRound'
import { ALL_MEDIA } from '../catalog'
import type { Media } from '../model'
import type { Bundle } from './feeds'

declare const __LEAN_WORDMARKS__: Record<string, string>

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
      const version = __LEAN_WORDMARKS__[row.id + '.png']
      if (version) row.wordmark = '/marks/' + row.id + '.png?v=' + version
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
export const recommended = surveyRound(
  media.map((item) => item.id),
  bundle.ranked,
)

// Some directory favicons are low-resolution. Only extract a symbol from
// a known version of the wordmark. A new asset falls back to the site's icon.
const symbols: Record<string, [width: number, height: number, symbolWidth: number, x?: number, y?: number]> =
  {
    setn: [474, 48, 184],
    udn: [640, 126, 126],
    storm: [640, 181, 172],
    upmedia: [135, 62, 55],
    newtalk: [461, 70, 59],
    ctitv: [408, 90, 180],
    cts: [640, 185, 185],
    mnews: [640, 120, 85, 33, 29],
    epochtimes: [260, 59, 85],
    pts: [333, 69, 84],
  }

export function Logo({ media, size }: { media: Media; size: number }) {
  const [missing, fail] = useState<string>()
  const [missingMark, failMark] = useState(false)
  const row = bundle.rows.find((m) => m.id === media.id)!
  const symbol = symbols[media.id]
  if (symbol && row.wordmark && !missingMark) {
    const [width, height, crop, x = 0, y = 0] = symbol
    const fill = media.id === 'cts' || media.id === 'udn' ? 100 : media.id === 'ctitv' && size <= 32 ? 96 : 82
    const scale = fill / Math.max(crop, height - 2 * y)
    return (
      <span
        className="pl-logo pl-symbol"
        data-symbol={media.id}
        aria-hidden
        style={{ '--icon-size': size + 'px' } as React.CSSProperties}
      >
        <img
          alt=""
          draggable={false}
          src={row.wordmark}
          onError={() => failMark(true)}
          style={{
            width: width * scale + '%',
            left: (100 - crop * scale) / 2 - x * scale + '%',
            // The right edge of the PTS symbol follows the diagonal of the P.
            clipPath:
              media.id === 'pts'
                ? 'polygon(0 0, 25.3% 0, 20.6% 100%, 0 100%)'
                : `inset(${(100 * y) / height}% ${100 - (100 * (x + crop)) / width}% ${(100 * y) / height}% ${(100 * x) / width}%)`,
          }}
          onLoad={({ currentTarget }) => {
            if (currentTarget.naturalWidth !== width || currentTarget.naturalHeight !== height) failMark(true)
          }}
        />
      </span>
    )
  }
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
      src={row.icon}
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
