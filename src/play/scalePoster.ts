import { percentText, trafficBands, type Spectrum } from './posterTraffic'
import { labels, type Point } from './scale'

export type ScaleEntry = { id: string; name: string; point: Point }
const title = '我眼中的媒體'
const host = 'lean.comeout.tw'
export const answerUrl = 'https://' + host + '/#readers'
export const invitation = '換你了，你怎麼看這些媒體？'

export function posterAuthor(input: string) {
  // Keep signatures on one line and prevent directional overrides.
  return input
    .replace(/[\p{Cc}\p{Bidi_Control}\u200B\uFEFF]/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
}

const note = '個人觀察，非媒體立場定論，也不代表我的政治認同。'

export function scaleText(rows: ScaleEntry[], period: string) {
  return [
    `Lean · ${title} · 五段量尺`,
    period,
    ...rows.map((row) => row.name + '　' + labels[row.point]),
    note,
    '換你了，哪一家跟我看法最不同？',
  ].join('\n')
}

// Compare only the visible, same-period text. No opaque metadata or external links.
export function parseScaleCard(input: string, period: string, outlets: readonly { name: string; id: string }[]) {
  if (input.length > 8000) return null
  const plain = input.replaceAll('\r\n', '\n').trim()
  const lines = plain.split('\n').slice(2, -2)
  if (!lines.length || lines.length > outlets.length) return null
  const rows: ScaleEntry[] = []
  for (const line of lines) {
    const [name, label] = line.split('　')
    const matches = outlets.filter((m) => m.name === name)
    const point = labels.findIndex((text) => text === label)
    if (point < 0 || matches.length !== 1 || rows.some((r) => r.name === name)) return null
    rows.push({ id: matches[0].id, name, point: point as Point })
  }
  return scaleText(rows, period) === plain ? rows : null
}

export type PosterFormat = '4:5' | '9:16' | 'free'
export type PosterTheme = 'light' | 'dark'
const palettes = {
  dark: {
    paper: '#0b0c10',
    ink: '#f7f9ff',
    muted: '#bac3d1',
    surface: '#2c3340',
    colors: ['#1848c2', '#76aaf2', '#414958', '#53c8a1', '#006e52'],
    contrast: ['#ffffff', '#0a244a', '#ffffff', '#033729', '#ffffff'],
  },
  light: {
    paper: '#fafbff',
    ink: '#0e2036',
    muted: '#425776',
    surface: '#e5eaf1',
    colors: ['#2254ca', '#a5ccff', '#e7ebf1', '#99e7c8', '#007855'],
    contrast: ['#ffffff', '#0d305a', '#263343', '#00412e', '#ffffff'],
  },
} as const
const lowContrastMarks = new Set(['taisounds', 'knews', 'rti', 'ebc', 'hakkatv', 'daai', 'people', 'ltn'])
export const paleMarks = new Set(['nextapple', 'mirrordaily', 'life', 'cdn_news', 'ksnews', 'musou', 'coolloud'])
type Mark = { image: HTMLImageElement; wordmark: boolean }
export async function loadMarks(
  rows: ScaleEntry[],
  catalog: { id: string; icon: string; wordmark?: string }[],
  full: ReadonlySet<string>,
) {
  const marks = new Map<string, Mark>()
  await Promise.all(
    rows.map(async ({ id }) => {
      const outlet = catalog.find((m) => m.id === id)
      if (!outlet) return
      for (const wordmark of full.has(id) ? [true, false] : [false]) {
        const url = wordmark ? outlet.wordmark : outlet.icon
        if (!url?.startsWith('data:image/png;base64,')) continue
        const image = new Image()
        image.src = url
        try {
          await image.decode()
          marks.set(id, { image, wordmark })
          return
        } catch {
          // A missing wordmark falls back to the original icon with the full name.
        }
      }
    }),
  )
  return marks
}

// Work in 1200-wide coordinates throughout, including the preview hit areas.
const frames = {
  '4:5': { width: 1200, height: 1500, top: 170, footer: 76 },
  '9:16': { width: 1080, height: 1920, top: 202, footer: 96 },
  free: { width: 1200, height: 4096, top: 202, footer: 96 },
}

export function markLayout(rows: ScaleEntry[], full: ReadonlySet<string>, format: PosterFormat = 'free') {
  const { width, height, top, footer } = frames[format]
  const available = (height * 1200) / width - top - footer
  const members = trafficBands.map((_, i) => rows.filter((r) => r.point === i))
  const slots = (row: ScaleEntry) => (full.has(row.id) ? 2 : 1)
  const pack = (capacity: number) =>
    trafficBands.map((name, i) => {
      const compact = members[i].every((m) => !full.has(m.id))
      const lines: ScaleEntry[][] = []
      let space = 0
      for (const member of members[i]) {
        if (slots(member) > space) {
          lines.push([])
          space = capacity || (compact ? 5 : 4)
        }
        lines[lines.length - 1].push(member)
        space -= slots(member)
      }
      return { name, lines, compact }
    })
  if (format === 'free') {
    const groups = pack(0)
    const lineCount = groups.reduce((n, g) => n + Math.max(1, g.lines.length), 0)
    const pitch = Math.min(120, Math.floor((available - 5 * 88) / lineCount))
    return groups.map((g) => {
      const rowHeight = g.compact && lineCount <= 23 ? 138 : pitch
      return { ...g, rowHeight, height: g.lines.length ? 88 + g.lines.length * rowHeight : 115 }
    })
  }

  // Choose the largest useful mark size given both line width and available height.
  const room = available - 5 * 64
  const candidates = [4, 5, 6, 7, 8, 9, 10].map((capacity) => {
    const groups = pack(capacity)
    const count = groups.reduce((n, g) => n + g.lines.length, 0)
    const pitch = Math.min(150, room / Math.max(count, 1))
    // A wordmark uses two slots and is typically about 3.2 times as wide as it is tall.
    const wide = groups.some((g) => !g.compact)
    const score = Math.min(pitch, (760 / capacity) * (wide ? 2 / 3.2 : 1))
    return { groups, pitch, count, score }
  })
  const { groups, pitch, count } = candidates.reduce((a, b) => (a.score >= b.score ? a : b))
  const padding = (room - pitch * count) / groups.length
  return groups.map((g, index) => {
    // Avoid a lone last logo when the same number of lines can be balanced.
    if (g.lines.length > 1 && members[index].every((m) => slots(m) === slots(g.lines[0][0]))) {
      const rest = members[index]
      g.lines = g.lines.map((_, i) => rest.splice(0, Math.ceil(rest.length / (g.lines.length - i))))
    }
    return { ...g, rowHeight: pitch, height: 64 + padding + g.lines.length * pitch }
  })
}
export function scalePoster(
  canvas: HTMLCanvasElement,
  data: Spectrum,
  marks: Map<string, Mark>,
  full: ReadonlySet<string>,
  {
    theme = 'dark',
    sample = false,
    format = '4:5',
    author = '',
  }: { theme?: PosterTheme; sample?: boolean; format?: PosterFormat; author?: string } = {},
) {
  const rows = data.values
  if (!rows.length && !sample) throw Error('沒有可分享的觀察。')
  const width = 1200
  const frame = frames[format]
  const top = frame.top
  const fixed = format !== 'free'
  const groups = markLayout(rows, full, format)
  const bottom = top + groups.reduce((s, g) => s + g.height, 0)
  const logicalHeight = bottom + frame.footer
  canvas.width = frame.width
  canvas.height = fixed ? frame.height : logicalHeight
  const context = canvas.getContext('2d')
  if (!context) throw Error('無法繪圖')
  const c = context
  const ratio = frame.width / width
  c.scale(ratio, ratio)
  const family = 'Arial,"PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif'
  const { paper, ink, muted, surface, colors, contrast } = palettes[theme]
  function text(
    s: string,
    x: number,
    y: number,
    size: number,
    color: string = ink,
    max = 1100,
    align: CanvasTextAlign = 'center',
    weight = 700,
  ) {
    c.font = weight + ' ' + size + 'px ' + family
    c.fillStyle = color
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(s, x, y, max)
  }
  function box(x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fillStyle = color
    c.fill()
  }
  box(0, 0, width, logicalHeight, 0, paper)
  const headerY = top / 2 - 22
  text(title, 38, headerY, 62, ink, 460, 'left', 900)
  if (sample) {
    box(432, headerY - 24, 98, 48, 24, surface)
    text('示意', 481, headerY, 28, muted)
  }
  const signature = posterAuthor(author) || '匿名'
  const signatureWidth = sample ? 514 : 600
  const signatureSize = Math.min(44, signatureWidth / Math.max(1, Array.from(signature).length))
  const signatureY = headerY + 1
  text(signature, 1162, signatureY, signatureSize, muted, signatureWidth, 'right')
  const avatar = 1162 - Math.min(signatureWidth, c.measureText(signature).width) - 38
  c.strokeStyle = muted
  c.lineWidth = 4
  c.lineCap = 'round'
  c.beginPath()
  c.arc(avatar, signatureY - 11, 10, 0, Math.PI * 2)
  c.stroke()
  c.beginPath()
  c.arc(avatar, signatureY + 22, 17, Math.PI, 2 * Math.PI)
  c.stroke()

  const left = 96,
    right = width - left
  text('網站', left, top - 36, 35, muted)
  text('YouTube', right, top - 36, 35, muted)
  const height = bottom - top
  function stack(x: number, metric: Spectrum['web']) {
    const parts = metric.shares.flatMap(({ percent }, i) =>
      percent !== null && percent > 0 ? [{ percent, color: colors[i], labelColor: contrast[i] }] : [],
    )
    const w = 124
    c.save()
    c.beginPath()
    c.roundRect(x - w / 2, top, w, height, 22)
    c.clip()
    if (!parts.length) {
      box(x - w / 2, top, w, height, 0, surface)
      text('—', x, top + height / 2, 46, muted)
    }
    let start = top
    const centers = parts.map(({ percent, color }, i) => {
      const end = i === parts.length - 1 ? bottom : start + (height * percent) / 100
      c.fillStyle = color
      c.fillRect(x - w / 2, start, w, end - start)
      const center = (start + end) / 2
      start = end
      return center
    })
    // Keep thin segments proportional. Only their labels may move.
    let last = top - 28
    centers.forEach((center, i) => {
      const y = Math.min(bottom - 32 - 60 * (parts.length - 1 - i), Math.max(center, last + 60))
      last = y
      const { percent, color, labelColor } = parts[i]
      const h = (percent * height) / 100
      if (h < 38 || Math.abs(y - center) > 1) box(x - w / 2 + 4, y - 22, w - 8, 44, 12, color)
      text(percentText(percent), x, y, h < 56 ? 30 : 38, labelColor, w - 12, 'center', 800)
    })
    c.restore()
  }
  stack(left, data.web)
  stack(right, data.yt)
  const gradient = c.createLinearGradient(0, top, 0, bottom)
  // Match the exact bar colors behind each group. Blend only near the seams.
  let offset = 0
  groups.forEach((g, i) => {
    const blend = Math.min(42, g.height / 3)
    gradient.addColorStop((offset + blend) / height, colors[i])
    offset += g.height
    gradient.addColorStop((offset - blend) / height, colors[i])
  })
  const inset = 186
  box(inset, top, width - inset * 2, height, 26, gradient)
  // Expose the five bands and the first occupied row for the magnifier.
  // These fractions never change the exported artwork.
  let focus: { y: number; top: number; bottom: number } | undefined
  let y = top
  groups.forEach(({ name, compact, height, lines, rowHeight }, i) => {
    const start = fixed ? (height - lines.length * rowHeight) / 2 + 16 : 68
    text(name, 600, y + (lines.length ? start - (fixed ? 21 : 26) : height / 2), fixed ? 32 : 36, contrast[i], 300)
    lines.forEach((batch, j) => {
      const cy = y + start + rowHeight * (j + 0.5)
      focus ??= {
        y: cy / logicalHeight,
        top: top / logicalHeight,
        bottom: bottom / logicalHeight,
      }
      const tileH = fixed ? Math.min(rowHeight - 8, 128) : Math.min(rowHeight - 14, 112)
      const gap = compact ? 22 : 16
      const wideCount = batch.filter((m) => full.has(m.id)).length
      const square = Math.min(tileH, (760 + gap) / (batch.length + wideCount) - gap)
      const wideWidth =
        (760 - gap * (batch.length - 1) - square * (batch.length - wideCount)) / Math.max(1, wideCount)
      const sizes = batch.map(({ id }) => {
        if (!fixed) return full.has(id) ? (batch.length === 1 ? 394 : 326) : tileH
        return full.has(id) ? Math.min(356, wideWidth) : square
      })
      let left = 600 - (sizes.reduce((s, w) => s + w, 0) + gap * (batch.length - 1)) / 2
      batch.forEach(({ name, id }, k) => {
        const w = sizes[k]
        const x = left + w / 2
        const mark = marks.get(id)
        const wide = full.has(id)
        const pad = fixed ? 4 : 10
        let textStart = left + pad
        if (mark) {
          const { image, wordmark } = mark
          const withName = wide && !wordmark
          // Limit very wide logos even in short rows. Leave their tap areas intact.
          const fill = fixed ? 0.82 : 0.78
          const limit = withName ? Math.min(w * 0.22, tileH) : Math.min(w, tileH * 4.3) * fill
          const limitH = tileH * fill
          const scale = Math.min(limit / image.naturalWidth, limitH / image.naturalHeight)
          const dw = image.naturalWidth * scale
          const dh = image.naturalHeight * scale
          const dx = withName ? left + pad : x - dw / 2
          c.save()
          if (!wordmark) {
            c.beginPath()
            c.roundRect(dx, cy - dh / 2, dw, dh, Math.min(15, dh / 6))
            c.clip()
          }
          c.imageSmoothingQuality = 'high'
          // Follow the artwork's alpha channel, never the rectangular image bounds.
          const darkBand = contrast[i] === '#ffffff'
          const pale = wordmark && paleMarks.has(id)
          if (darkBand || pale || (wordmark && lowContrastMarks.has(id))) {
            c.shadowColor = pale ? '#071932e6' : '#f5faffed'
            c.shadowBlur = 1.1
            const radius = Math.min(dh / 18, wordmark && (darkBand || pale) ? 3 : 1.6)
            for (let step = 0; step < 8; step++) {
              const angle = (step * Math.PI) / 4
              // Cast just the silhouette from off-canvas so translucent pixels
              // of the actual mark are composited only once.
              c.shadowOffsetX = canvas.width + Math.cos(angle) * radius
              c.shadowOffsetY = Math.sin(angle) * radius
              c.drawImage(image, dx - width, cy - dh / 2, dw, dh)
            }
            c.shadowColor = 'transparent'
          }
          c.drawImage(image, dx, cy - dh / 2, dw, dh)
          c.restore()
          if (withName) textStart = dx + dw + pad
        }
        if (!mark || (wide && !mark.wordmark)) {
          const available = left + w - pad - textStart
          const center = textStart + available / 2
          const chars = Array.from(name)
          if (chars.length > 7 && /[一-龥]/.test(name) && available < 310) {
            const cut = name.indexOf(' ') > 0 ? name.indexOf(' ') : Math.ceil(chars.length / 2)
            const size = Math.min(31, tileH / 2.25)
            text(chars.slice(0, cut).join(''), center, cy - size * 0.55, size, contrast[i], available)
            text(chars.slice(cut).join('').trim(), center, cy + size * 0.55, size, contrast[i], available)
          } else text(name, center, cy, Math.min(42, tileH * 0.85), contrast[i], available)
        }
        left += w + gap
      })
    })
    y += height
  })
  const baseline = bottom + frame.footer / 2
  text('Lean', 36, baseline, 45, ink, 146, 'left', 900)
  box(36 + c.measureText('Lean').width + 5, baseline + 6, 12, 12, 6, '#ff793e')
  text('換你標註', 774, baseline, 34, muted, 150, 'right')
  c.beginPath()
  c.moveTo(798, baseline)
  c.lineTo(834, baseline)
  c.moveTo(822, baseline - 12)
  c.lineTo(834, baseline)
  c.lineTo(822, baseline + 12)
  c.stroke()
  text(host, 1164, baseline, 40, ink, 304, 'right', 800)
  return focus ?? { y: 0, top: 0, bottom: 1 }
}
