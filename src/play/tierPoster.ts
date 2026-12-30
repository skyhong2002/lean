import { drawMark, paleMarks, posterAuthor, validMarkUrl, type PosterTheme } from './scalePoster'

export const tierLabels = ['夯', '頂級', '人上人', 'NPC', '拉完了'] as const
export const tierColors = ['#ff746b', '#ffa867', '#ffda69', '#b5e891', '#93d4ff'] as const

type Outlet = { id: string; name: string; wordmark?: string; icon: string }

const palettes = {
  light: {
    paper: '#fafbff',
    ink: '#0e2036',
    muted: '#425776',
    rule: '#c4cfde',
    rows: ['#ffffff', '#f0f4fa'],
    empty: '#8999b1',
  },
  dark: {
    paper: '#0b0c10',
    ink: '#f7f9ff',
    muted: '#bac3d1',
    rule: '#3e495c',
    rows: ['#19222f', '#202c3b'],
    empty: '#8596ae',
  },
}
const family = 'Arial, "PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", sans-serif'
// These logos also have faint or fine lettering on the light tier rows.
const lightTierMarks = new Set([...paleMarks, 'people', 'hakkatv', 'knews', 'cmmedia', 'daai', 'eracom', 'taisounds', 'cna', 'cts', 'upmedia', 'ctitv'])

export function tierTheme(): PosterTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

// Repaint just the heading when the reader types. Never re-fetch the artwork
// or attach the typed name to the underlying anonymous canvas.
export function drawTierHeading(c: CanvasRenderingContext2D, theme: PosterTheme, author: string) {
  const { paper, ink, muted } = palettes[theme]
  c.save()
  c.fillStyle = paper
  c.fillRect(0, 0, 1200, 150)
  c.textBaseline = 'middle'
  c.textAlign = 'left'
  c.fillStyle = ink
  c.font = '900 72px ' + family
  c.fillText('我的媒體評價', 36, 80, 470)
  const signature = posterAuthor(author) || '匿名'
  const size = Math.min(50, 560 / Array.from(signature).length)
  c.font = '700 ' + size + 'px ' + family
  c.fillStyle = muted
  c.textAlign = 'right'
  c.fillText(signature, 1164, 80, 560)
  const avatar = 1164 - Math.min(560, c.measureText(signature).width) - 38
  c.strokeStyle = muted
  c.lineWidth = 4
  c.lineCap = 'round'
  c.beginPath()
  c.arc(avatar, 69, 10, 0, Math.PI * 2)
  c.stroke()
  c.beginPath()
  c.arc(avatar, 102, 17, Math.PI, Math.PI * 2)
  c.stroke()
  c.restore()
}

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
      return { image, wordmark: src !== row.icon }
    } catch {
      // An undecodable logo falls back to the outlet's name.
    }
  }
}

export async function tierPoster(rows: Outlet[], ratings: Record<string, number>, theme = tierTheme()) {
  const groups = tierGroups(rows, ratings)
  const outlets = groups.flat()
  if (!outlets.length) throw Error('沒有已評媒體')
  const marks = new Map(await Promise.all(outlets.map(async (row) => [row.id, await mark(row)] as const)))
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw Error('無法產生圖片')
  const c = context
  const { paper, ink, muted, rule, rows: surfaces, empty } = palettes[theme]
  function label(text: string, x: number, y: number, size: number, width: number, color = ink) {
    c.font = '800 ' + size + 'px ' + family
    c.fillStyle = color
    c.fillText(text, x, y, width)
  }
  // Four names in a single band are tiny at phone width. Give short
  // groups two per line and let the larger groups use more columns.
  const lines = groups.map(({ length }) => {
    const columns = length <= 4 ? 2 : 3
    return Math.max(1, Math.ceil(length / columns))
  })
  const lineCount = lines.reduce((a, b) => a + b)
  // Preserve the compact default poster. Longer custom lists need enough
  // vertical space for multiple lines of full wordmarks.
  const pitch = Math.max(82, Math.min(176, Math.floor((lineCount <= 10 ? 980 : 1170) / lineCount)))
  const gutter = 4
  const heights = lines.map((n) => Math.max(110, n * pitch + 12))
  const height = heights.reduce((a, b) => a + b, 0) + 6 * gutter
  canvas.width = 1200
  canvas.height = 150 + height + 96
  c.fillStyle = paper
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.textBaseline = 'middle'
  drawTierHeading(c, theme, '')
  c.fillStyle = rule
  c.beginPath()
  c.roundRect(36, 150, 1128, height, 30)
  c.fill()
  c.beginPath()
  c.roundRect(40, 154, 1120, height - 8, 26)
  c.save()
  c.clip()
  c.textAlign = 'center'
  function drawCell(row: Outlet, x: number, y: number, width: number, pitch: number) {
    const mark = marks.get(row.id)
    if (mark?.wordmark) {
      const { image } = mark
      const scale = Math.min(
        (width * 0.9) / image.width,
        (pitch * 0.88) / image.height,
        // Keep a wide, deep wordmark from dominating its neighbours.
        Math.sqrt((width * pitch * 0.62) / (image.width * image.height)),
        2.5,
      )
      const w = image.width * scale
      const h = image.height * scale
      c.save()
      const dx = x - w / 2
      const dy = y - h / 2
      c.imageSmoothingQuality = 'high'
      if (theme === 'dark' || lightTierMarks.has(row.id)) {
        drawMark(c, mark, row.id, theme === 'dark', dx, dy, scale, width * 0.9, pitch * 0.88)
      } else c.drawImage(image, dx, dy, w, h)
      c.restore()
    } else {
      // An icon alone may not identify the outlet. Keep it and the name
      // together in the same cell even when the full wordmark fails.
      const image = mark?.image
      const scale = image ? Math.min((width * 0.2) / image.width, (pitch * 0.72) / image.height) : 0
      const w = image ? image.width * scale : 0
      const h = image ? image.height * scale : 0
      const gap = image ? width * 0.035 : 0
      // Measure at the maximum size, then shrink both axes together.
      // A fillText maxWidth would squeeze the glyphs horizontally.
      c.font = '800 58px ' + family
      const measured = c.measureText(row.name).width
      const size = Math.min(58, pitch * 0.65, (58 * (width * 0.92 - w - gap)) / measured)
      c.font = '800 ' + size + 'px ' + family
      const nameWidth = c.measureText(row.name).width
      const dx = x - (w + gap + nameWidth) / 2
      if (mark && image) {
        c.save()
        c.beginPath()
        c.roundRect(dx, y - h / 2, w, h, Math.min(16, h / 6))
        c.clip()
        c.imageSmoothingQuality = 'high'
        if (theme === 'dark' && row.id === 'ftv') drawMark(c, mark, row.id, true, dx, y - h / 2, scale)
        else c.drawImage(image, dx, y - h / 2, w, h)
        c.restore()
      }
      c.fillStyle = ink
      c.fillText(row.name, dx + w + gap + nameWidth / 2, y)
    }
  }
  let top = 154
  groups.forEach((group, i) => {
    const h = heights[i]
    c.fillStyle = tierColors[i]
    c.fillRect(40, top, 194, h)
    label(tierLabels[i], 137, top + h / 2, i === 0 ? 68 : 48, 170, '#17191c')
    c.fillStyle = surfaces[i % 2]
    c.fillRect(238, top, 922, h)
    if (!group.length) label('—', 699, top + h / 2, 42, 80, empty)
    const width = Math.min(496, 884 / Math.max(1, Math.ceil(group.length / lines[i])))
    let index = 0
    for (let position = 0; index < group.length; position++) {
      // Balance line lengths without changing the order, e.g. 3+2+2 for seven.
      const count = Math.ceil((group.length - index) / (lines[i] - position))
      const y = top + h / 2 + (position - (lines[i] - 1) / 2) * pitch
      for (let j = 0; j < count; j++) {
        const row = group[index++]
        const x = 699 + (j - (count - 1) / 2) * width
        drawCell(row, x, y, width, lines[i] === 1 ? h - 12 : pitch)
      }
    }
    top += h + gutter
  })
  c.restore()
  c.textAlign = 'left'
  const baseline = top + 48
  label('Lean', 36, baseline, 52, 154)
  c.beginPath()
  c.arc(36 + Math.min(154, c.measureText('Lean').width) + 12, baseline + 13, 7, 0, Math.PI * 2)
  c.fillStyle = '#ff793e'
  c.fill()
  label('從夯到拉', 222, baseline, 42, 190, muted)
  c.textAlign = 'right'
  label('換你排', 675, baseline, 48, 170, muted)
  c.strokeStyle = muted
  c.lineWidth = 5
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  c.moveTo(700, baseline)
  c.lineTo(742, baseline)
  c.moveTo(727, baseline - 15)
  c.lineTo(742, baseline)
  c.lineTo(727, baseline + 15)
  c.stroke()
  label('lean.comeout.tw', 1164, baseline, 50, 400)
  // The magnifier pins the same five rows, independent of wrapping.
  const tracks = [150, ...heights.map((h, i) => h + (i === heights.length - 1 ? 2 : 1) * gutter), 96]
  return { canvas, paper, rule, tracks: tracks.map((n) => n + 'fr').join(' ') }
}
