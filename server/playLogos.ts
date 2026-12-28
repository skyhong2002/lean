// Offline only. Never expose the spare publishers as ballot entries.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { ALL_MEDIA } from '../src/catalog.ts'
import { posterDomain } from './posterSites.ts'
import type { Bundle } from '../src/play/feeds.ts'

const dir = 'private/lean-logos'
const wideDir = 'private/lean-wordmarks'
const domains = new Map(ALL_MEDIA.map((m) => [m.id, posterDomain(m.url)]))
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
type Logo = { id: string; name: string; rank: number | null; domain: string; sha256: string; url: string }
type Manifest = { month: string; rows: Logo[] }
type Reviewed = Record<string, { id: string; source: string; sha256: string }>
// The 新文易數 marks retain more legible lettering at mobile size for these outlets.
const keepTag = new Set(['ttv', 'cts', 'pts', 'hakkatv', 'taipeitimes'])

export function checkedLogo(bytes: Buffer, hash: string, wide = false) {
  const width = bytes.length >= 24 ? bytes.readUInt32BE(16) : 0
  const height = bytes.length >= 24 ? bytes.readUInt32BE(20) : 0
  if (
    bytes.length > 262144 ||
    bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' ||
    bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND' ||
    width < 64 ||
    (wide ? width > 640 || height < 16 || height > width : width > 512 || height !== width) ||
    digest(bytes) !== hash
  )
    throw Error('圖示版本或尺寸不符')
  return width
}

export function loadLogos(bundle: Pick<Bundle, 'rows'>) {
  for (const [path, field] of [
    [dir, 'icon'],
    [wideDir, 'wordmark'],
  ] as const) {
    if (!existsSync(path + '/manifest.json')) continue
    const { rows }: Manifest = JSON.parse(readFileSync(path + '/manifest.json', 'utf8'))
    for (const item of bundle.rows) {
      const logo = rows.find((m) => m.id === item.id && m.domain === domains.get(item.id))
      if (!logo || !/^[a-z0-9_-]+$/.test(item.id)) continue
      try {
        const bytes = readFileSync(path + '/' + item.id + '.png')
        checkedLogo(bytes, logo.sha256, field === 'wordmark')
        item[field] = 'data:image/png;base64,' + bytes.toString('base64')
      } catch {
        console.warn('沿用原目錄圖示', item.id, field)
      }
    }
  }
}

if (import.meta.main) {
  const base: Manifest = JSON.parse(readFileSync('private/logo-prefetch/manifest.json', 'utf8'))
  const reviewed: Reviewed = JSON.parse(readFileSync('private/logo-official/manifest.json', 'utf8')).rows
  const ranks = new Set(base.rows.map((r) => r.rank))
  if (
    !Array.from({ length: 50 }, (_, i) => i + 1).every((rank) => ranks.has(rank)) ||
    !ALL_MEDIA.every((m) => base.rows.some((row) => row.id === m.id && row.domain === domains.get(m.id))) ||
    new Set(base.rows.map((row) => row.id)).size !== base.rows.length
  )
    throw Error('預抓名單不完整')
  const assets = base.rows.map(({ id, name, rank, domain, sha256, url }) => {
    if (!/^[a-z0-9_-]{1,64}$/.test(id)) throw Error('無效的媒體代碼')
    const replacement = !keepTag.has(id) && reviewed[id]?.id === id ? reviewed[id] : undefined
    const location = replacement ? 'official' : 'prefetch'
    const bytes = readFileSync('private/logo-' + location + '/' + id + '.png')
    const hash = replacement?.sha256 ?? sha256
    const size = checkedLogo(bytes, hash)
    const source = replacement?.source ?? url
    const provider = new URL(source).hostname
    const kind = provider === 'tag.observe.tw' ? '新文易數' : provider === 'youtube.observe.tw' ? '有影' : '官網'
    return { bytes, row: { id, name, rank, domain, size, kind, url: source, sha256: hash } }
  })
  const rows = assets.map((asset) => asset.row)
  if (new Set(rows.map((m) => m.sha256)).size !== rows.length) throw Error('不同品牌的圖示相同，請重新核對')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const { bytes, row } of assets) writeFileSync(dir + '/' + row.id + '.png', bytes, { mode: 0o600 })
  const manifest = { month: base.month, builtAt: new Date().toISOString(), rows }
  writeFileSync(dir + '/manifest.tmp', JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
  renameSync(dir + '/manifest.tmp', dir + '/manifest.json')
  console.log(
    base.month,
    rows.length,
    '家圖示',
    ['官網', '有影', '新文易數'].map((kind) => [kind, rows.filter((row) => row.kind === kind).length]),
  )
}
