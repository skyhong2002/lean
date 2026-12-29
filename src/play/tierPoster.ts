import { paleMarks, validMarkUrl } from './scalePoster'

export const tierLabels = ['夯', '頂級', '人上人', 'NPC', '拉完了'] as const
export const tierColors = ['#ff746b', '#ffa867', '#ffda69', '#b5e891', '#93d4ff'] as const

type Outlet = { id: string; name: string; wordmark?: string; icon: string }

// The board and the exported image use the same order and the same five groups.
// No stance, skipped media, account data or estimates enter this image.
export function tierGroups<T extends { id: string }>(rows: T[], ratings: Record<string, number>) {
  return tierLabels.map((_, i) => rows.filter((row) => ratings[row.id] === i))
}

async function mark(row: Outlet) {
  for (const src of [row.wordmark, row.icon]) {
    if (!validMarkUrl(src)) continue
    const image = new Image()
    image.src = src
    try {
      await image.decode()
      return image
    } catch {
      // An undecodable logo falls back to the outlet's name.
    }
  }
}

export async function tierPoster(rows: Outlet[], ratings: Record<string, number>) {
  const groups = tierGroups(rows, ratings)
  const outlets = groups.flat()
  if (!outlets.length) throw Error('沒有已評媒體')
  const marks = new Map(await Promise.all(outlets.map(async (row) => [row.id, await mark(row)] as const)))
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw Error('無法產生圖片')
  const c = context
  const ink = '#17191c'
  const family = 'Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
  function label(text: string, x: number, y: number, size: number, width: number, color = ink) {
    c.font = '800 ' + size + 'px ' + family
    c.fillStyle = color
    c.fillText(text, x, y, width)
  }
  // Use as few lines as practical for a full catalogue, while leaving
  // singletons legible when other levels have dozens of outlets.
  const cols = outlets.length <= 12 ? 3 : outlets.length <= 29 ? 4 : 5
  const lines = groups.map((group) => Math.max(1, Math.ceil(group.length / cols)))
  const lineCount = lines.reduce((a, b) => a + b)
  const pitch = Math.min(176, Math.floor(1130 / lineCount))
  const gutter = 4
  const heights = lines.map((n) => Math.max(110, n * pitch + 12))
  const height = heights.reduce((a, b) => a + b, 0) + 6 * gutter
  canvas.width = 1200
  canvas.height = 150 + height + 96
  c.fillStyle = '#fafafa'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.textBaseline = 'middle'
  label('我的媒體評價', 44, 80, 72, 690)
  c.textAlign = 'right'
  label('從夯到拉', 1156, 87, 44, 310)
  c.fillStyle = ink
  c.beginPath()
  c.roundRect(36, 150, 1128, height, 30)
  c.fill()
  c.beginPath()
  c.roundRect(40, 154, 1120, height - 8, 26)
  c.save()
  c.clip()
  c.textAlign = 'center'
  let top = 154
  groups.forEach((group, i) => {
    const h = heights[i]
    c.fillStyle = tierColors[i]
    c.fillRect(40, top, 194, h)
    label(tierLabels[i], 137, top + h / 2, i === 0 ? 68 : 48, 170)
    c.fillStyle = i % 2 ? '#f0f1f3' : '#fff'
    c.fillRect(238, top, 922, h)
    if (!group.length) label('—', 699, top + h / 2, 42, 80, '#c0c3ca')
    const count = Math.ceil(group.length / lines[i])
    const width = Math.min(496, 884 / count)
    group.forEach((row, j) => {
      const position = Math.floor(j / count)
      const n = Math.min(count, group.length - position * count)
      const x = 699 + ((j % count) - (n - 1) / 2) * width
      const y = top + h / 2 + (position - (lines[i] - 1) / 2) * pitch
      const image = marks.get(row.id)
      if (image) {
        const scale = Math.min(
          (width - (count < 3 ? 46 : 32)) / image.width,
          (pitch - Math.min(34, pitch * 0.2)) / image.height,
          2.5,
        )
        const w = image.width * scale
        const h = image.height * scale
        c.save()
        if (paleMarks.has(row.id)) {
          c.fillStyle = '#334052'
          c.beginPath()
          c.roundRect(x - w / 2 - 8, y - h / 2 - 6, w + 16, h + 12, 6)
          c.fill()
        }
        c.drawImage(image, x - w / 2, y - h / 2, w, h)
        c.restore()
      } else label(row.name, x, y, 32, width - 14)
    })
    top += h + gutter
  })
  c.restore()
  c.textAlign = 'left'
  label('Lean.', 42, top + 43, 38, 144)
  c.textAlign = 'right'
  label('換你排  →  lean.comeout.tw', 1154, top + 43, 33, 610)
  // The magnifier pins the same five rows, independent of wrapping.
  const tracks = [150, ...heights.map((h, i) => h + (i === heights.length - 1 ? 2 : 1) * gutter), 96]
  return { canvas, tracks: tracks.map((n) => n + 'fr').join(' ') }
}
