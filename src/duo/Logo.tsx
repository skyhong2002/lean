import { ALL_MEDIA } from '../catalog'
import type { Media } from '../model'

const branding: { id: string; name: string; icon: string }[] = JSON.parse(
  document.getElementById('duo-media')?.textContent || '[]',
)
export const media = branding.length
  ? branding.map((row) => {
      const base = ALL_MEDIA.find((m) => m.id === row.id)!
      return { ...base, name: row.name, aliases: [...base.aliases, base.name] }
    })
  : ALL_MEDIA

export function Logo({ media: m, size }: { media: Media; size: number }) {
  const src = branding.find((row) => row.id === m.id)?.icon
  return src ? (
    <img className="pl-logo" width={size} height={size} alt="" draggable={false} src={src} />
  ) : (
    <span aria-hidden className="pl-logo" style={{ width: size, height: size }}>
      {m.name.slice(0, 2)}
    </span>
  )
}
