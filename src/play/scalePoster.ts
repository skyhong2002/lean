import { percentText, trafficBands, type Spectrum } from './posterTraffic'
import { labels, type Point } from './scale'

export type ScaleEntry = { id: string; name: string; point: Point }
const title = '我眼中的媒體'
const host = 'lean.comeout.tw'
export const answerUrl = 'https://' + host + (import.meta.env?.MODE === 'production-play' ? '/' : '/#readers')
export const invitation = '換你了，你怎麼看這些媒體？'

export function posterAuthor(input: string) {
  // Keep signatures on one line and prevent directional overrides.
  return input
    .replace(/[\p{Cc}\p{Bidi_Control}\u200B\uFEFF]/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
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
// These transparent wordmarks contain only dark lettering. On a dark band
// the alpha mask preserves the gaps between strokes better than an outline.
const monochromeMarks = new Set([
  'anntw',
  'epochtimes',
  'gvm',
  'matsu_news',
  'mnews',
  'setn',
  'taiwanplus',
  'taro',
  'today_line_me',
  'udn',
])
// For these transparent assets the name can take a contrasting ink.
// The split falls in the transparent gap to the right of the publisher's
// symbol. A different version of the artwork falls back to the whole mark.
const wordmarkNames: Record<string, [width: number, height: number, split: number]> = {
  chinatimes: [640, 135, 266],
  ebc: [640, 83, 264],
  nextapple: [640, 126, 104],
  worldjournal: [640, 154, 203],
  ftv: [240, 48, 47],
  mirrordaily: [640, 309, 320],
  upmedia: [135, 62, 56],
  rti: [235, 58, 85],
  cts: [640, 185, 198],
  cdns: [575, 162, 174],
  knews: [640, 315, 301],
  taipeitimes: [318, 61, 64],
  ttv: [640, 108, 124],
  ydn: [315, 88, 105],
  cnyes: [464, 190, 193],
  i_meihua: [402, 128, 143],
  hakkatv: [640, 146, 158],
  daai: [350, 71, 140],
  reporter: [640, 93, 102],
  civilmedia: [580, 134, 164],
  newsmarket: [360, 47, 67],
}
const tintedMarks: Record<string, string> = {
  mirror: '#00203b',
  ksnews: '#142c42',
  coolloud: '#142c42',
  musou: '#142c42',
  taisounds: '#004a52',
  tnl: '#003968',
  einfo: '#034225',
  udnmoney: '#7e0010',
  ctwant: '#781f0c',
  ftnn: '#042562',
  pts: '#05356d',
  eracom: '#710b1a',
}
// The original artwork already contains a contrasting outline or backing.
const selfContained = new Set(['ctitv', 'newtalk', 'businesstoday', 'fountmedia'])
export const paleMarks = new Set([
  'nextapple',
  'mirrordaily',
  'life',
  'cdn_news',
  'ksnews',
  'musou',
  'coolloud',
  'businesstoday',
])
type Mark = { image: HTMLImageElement; wordmark: boolean }
export function validMarkUrl(url?: string): url is string {
  return !!url && (url.startsWith('data:image/png;base64,') ||
    /^\/(?:marks|media)\/[a-z0-9_-]+\.png(?:\?v=[a-f0-9]{12})?$/.test(url))
}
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
      for (const wordmark of full.has(id) && outlet.wordmark !== outlet.icon ? [true, false] : [false]) {
        const url = wordmark ? outlet.wordmark : outlet.icon
        if (!validMarkUrl(url)) continue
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
  // Reserve a full title line even when a fixed frame has many logo rows.
  const bandPadding = 88
  const room = available - 5 * bandPadding
  const candidates = [4, 5, 6, 7, 8, 9, 10].map((capacity) => {
    const groups = pack(capacity)
    const count = groups.reduce((n, g) => n + g.lines.length, 0)
    const pitch = Math.min(150, room / Math.max(count, 1))
    // Long names such as UDN and SETN need more room than two square symbols.
    // Prefer two columns while the frame can still fit legible rows.
    const wide = groups.some((g) => !g.compact)
    const score = Math.min(pitch, (760 / capacity) * (wide ? 2 / 4.2 : 1))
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
    return { ...g, rowHeight: pitch, height: bandPadding + padding + g.lines.length * pitch }
  })
}

export function drawMark(
  c: CanvasRenderingContext2D,
  mark: Mark,
  id: string,
  darkBand: boolean,
  dx: number,
  dy: number,
  scale: number,
  slotWidth = 0,
  slotHeight = 0,
) {
  const { image, wordmark } = mark
  const dw = image.naturalWidth * scale
  const dh = image.naturalHeight * scale
  const lettering = darkBand ? '#ffffff' : '#10253c'
  // A zero-blur shadow of the off-canvas image reproduces its alpha
  // mask in one color. Draw all unmodified portions in place.
  function drawPart(from: number, to: number, color?: string, top = 0, end = image.naturalHeight) {
    const offset = color ? 1200 : 0
    c.shadowColor = color ?? 'transparent'
    c.shadowOffsetX = color ? c.canvas.width : 0
    c.drawImage(
      image,
      from,
      top,
      to - from,
      end - top,
      dx + scale * from - offset,
      dy + scale * top,
      scale * (to - from),
      scale * (end - top),
    )
  }
  const namePart = wordmarkNames[id]
  const matches = (name: string, w: number, h: number) =>
    wordmark && id === name && image.naturalWidth === w && image.naturalHeight === h
  // In a short row, a stacked masthead can leave only a few pixels for
  // the Chinese name. Set the two original parts side by side. The optional
  // domain and English subline stay on the full-size game card.
  if (slotWidth > 0 && slotHeight > 0 && slotWidth > slotHeight * 2.6) {
    const short = matches('cna', 176, 118) ? [176, 88, 15, 89, 29]
      : matches('cts', 640, 185) ? [185, 185, 209, 25, 88]
      : matches('upmedia', 135, 62) ? [55, 62, 59, 5, 38]
      : null
    if (short) {
      const [sw, sh, sx, sy, nh] = short
      const nw = image.naturalWidth - sx
      const gap = slotWidth * 0.04
      const w = Math.min((slotHeight * sw) / sh, slotWidth * (id === 'cna' ? 0.32 : 0.25))
      const h = (w * sh) / sw
      const nameW = Math.min(slotWidth - gap - w, (slotHeight * nw) / nh)
      const nameH = (nameW * nh) / nw
      const left = dx + (dw - w - gap - nameW) / 2
      const mid = dy + dh / 2
      const reverse = darkBand && id !== 'cts'
      c.shadowColor = reverse ? '#d7f1ff' : 'transparent'
      c.shadowOffsetX = reverse ? c.canvas.width : 0
      c.drawImage(image, 0, 0, sw, sh, left - (reverse ? 1200 : 0), mid - h / 2, w, h)
      c.shadowColor = lettering
      c.shadowOffsetX = c.canvas.width
      c.drawImage(image, sx, sy, nw, nh, left + w + gap - 1200, mid - nameH / 2, nameW, nameH)
      return
    }
  }
  if (!wordmark && darkBand && id === 'ftv' && image.naturalWidth === 192 && image.naturalHeight === 192) {
    drawPart(0, 192, '#ffffff')
  } else if (!darkBand && matches('businesstoday', 196, 84)) {
    // The transparent white wordmark needs red ink on light surfaces.
    // The 200px-wide version already has its own red background.
    drawPart(0, 196, '#830014')
  } else if (matches('fountmedia', 192, 153) && !darkBand) {
    // A narrow navy keyline separates the red badge from the light blue and mint bands.
    const edge = Math.min(3, dh / 16)
    for (const [x, y] of [[-edge, 0], [edge, 0], [0, -edge], [0, edge]]) {
      c.save()
      c.translate(x, y)
      drawPart(0, 192, '#152842')
      c.restore()
    }
    drawPart(0, 192)
  } else if (matches('udn', 640, 126)) {
    // Keep the orange face intact when reversing the navy lettering.
    drawPart(0, 135)
    drawPart(135, 640, darkBand ? '#ffffff' : undefined)
  } else if (darkBand && matches('ettoday', 610, 99)) {
    drawPart(0, 159, '#ffffff')
    drawPart(159, 355)
    drawPart(355, 610, '#ffffff')
  } else if (matches('ltn', 640, 127)) {
    drawPart(0, 146)
    drawPart(146, 640, darkBand ? '#fff6df' : '#572f0a')
    if (darkBand) {
      c.translate(0.7, 0.6)
      drawPart(146, 640, '#fff6df')
    }
  } else if (matches('yahoo', 640, 134)) {
    drawPart(0, 483, darkBand ? '#f4eaff' : '#5000a9')
    drawPart(483, 640, darkBand ? '#ffffff' : undefined)
  } else if (!darkBand && matches('ebc', 640, 83)) {
    drawPart(0, 264, '#825000')
    drawPart(264, 640, lettering)
  } else if (matches('storm', 640, 181)) {
    // The diagonal crosses only the gap between the red and gray strokes.
    // Keep the upper stroke red while reversing the lower one on dark bands.
    c.save()
    c.beginPath()
    c.moveTo(dx, dy)
    c.lineTo(dx + 176 * scale, dy)
    c.lineTo(dx, dy + 132 * scale)
    c.closePath()
    c.save()
    c.clip()
    drawPart(0, 183)
    c.restore()
    c.rect(dx, dy, dw, dh)
    c.clip('evenodd')
    drawPart(0, 183, darkBand ? '#ffffff' : undefined)
    drawPart(183, 640, lettering)
    c.restore()
  } else if (matches('nownews', 640, 191)) {
    drawPart(0, 210, lettering, 0, 96)
    drawPart(0, 210, undefined, 96)
    drawPart(210, 640, lettering)
  } else if (matches('people', 640, 249)) {
    drawPart(0, 640, darkBand ? '#ffe2a3' : '#572f0a', 0, 182)
    // Deepen the gold strip without covering its reversed-out lettering.
    if (!darkBand) c.globalCompositeOperation = 'multiply'
    for (let i = 0; i < (darkBand ? 1 : 3); i++) drawPart(0, 640, undefined, 182)
  } else if (matches('cmmedia', 640, 169) || matches('taro', 277, 97)) {
    // Thicken the hairlines slightly so they survive phone-size downsampling.
    const ink = darkBand ? '#ffffff' : '#10253c'
    drawPart(0, image.naturalWidth, ink)
    c.translate(1.4, 1)
    drawPart(0, image.naturalWidth, ink)
  } else if (matches('tyenews', 640, 67)) {
    drawPart(0, 101)
    drawPart(101, 465, lettering)
    drawPart(465, 640)
  } else if (matches('cna', 176, 118)) {
    drawPart(0, 176, darkBand ? '#d7f1ff' : undefined, 0, 88)
    drawPart(0, 176, lettering, 88)
  } else if (darkBand && matches('bccnews', 126, 41)) {
    // The two black labels flank a blue strip with its own white text.
    drawPart(0, 36)
    drawPart(36, 126, lettering, 0, 25)
    drawPart(36, 126, undefined, 25, 33)
    drawPart(36, 126, lettering, 33)
  } else if (matches('nexttv', 272, 136)) {
    drawPart(0, 272, lettering, 0, 83)
    drawPart(0, 272, darkBand ? '#e3ffcf' : undefined, 83)
  } else if (matches('tvbs', 519, 96)) {
    drawPart(0, 323, darkBand ? '#d7f1ff' : '#003882')
    drawPart(323, 519, lettering)
  } else if (matches('ctitv', 408, 90)) {
    // The original keyline consumes much of a short row. Use the blue strokes
    // as the name mask and give the Chinese lettering more of the cell.
    const mask = document.createElement('canvas')
    mask.width = 228
    mask.height = 50
    const ink = mask.getContext('2d')
    if (ink) {
      ink.drawImage(image, -180, -28)
      const pixels = ink.getImageData(0, 0, mask.width, mask.height)
      const p = pixels.data
      for (let i = 0; i < p.length; i += 4) {
        p[i + 3] *= (255 - p[i]) / 255
        p[i] = darkBand ? 255 : 0
        p[i + 1] = darkBand ? 255 : 78
        p[i + 2] = darkBand ? 255 : 143
      }
      ink.putImageData(pixels, 0, 0)
      const width = slotWidth || dw
      const height = slotHeight || dh
      const icon = Math.min(width * 0.28, height * 2)
      const gap = width * 0.02
      const name = Math.min(width - icon - gap, height * mask.width / mask.height)
      const left = dx + (dw - icon - gap - name) / 2
      const mid = dy + dh / 2
      const h = name * mask.height / mask.width
      c.drawImage(image, 0, 0, 180, 90, left, mid - icon / 4, icon, icon / 2)
      c.drawImage(mask, left + icon + gap, mid - h / 2, name, h)
    } else drawPart(0, 408)
  } else if (matches('newtalk', 461, 70)) {
    // Suppress the white keyline on light bands and lift lettering on dark ones.
    c.globalCompositeOperation = darkBand ? 'screen' : 'multiply'
    drawPart(0, image.naturalWidth)
    if (darkBand) drawPart(0, image.naturalWidth)
  } else if (wordmark && namePart && namePart[0] === image.naturalWidth && namePart[1] === image.naturalHeight) {
    const reverseSymbol = darkBand && ['worldjournal', 'ttv', 'upmedia', 'i_meihua', 'knews'].includes(id)
    drawPart(0, namePart[2], reverseSymbol ? '#d7f1ff' : undefined)
    drawPart(namePart[2], image.naturalWidth, lettering)
    if (id === 'worldjournal' || id === 'knews' || id === 'daai') {
      // Keep thin wordmark strokes visible at phone width, especially on long cards.
      c.translate(0.8, 0.5)
      drawPart(namePart[2], image.naturalWidth, lettering)
    }
  } else if (wordmark && tintedMarks[id]) {
    drawPart(0, image.naturalWidth, darkBand ? '#ffffff' : tintedMarks[id])
  } else if (matches('yam', 285, 80)) {
    drawPart(0, 132, darkBand ? '#ffffff' : undefined)
    drawPart(132, 285, darkBand ? '#c1ffce' : '#034225')
  } else if (darkBand && wordmark && monochromeMarks.has(id)) {
    drawPart(0, image.naturalWidth, '#ffffff')
  } else if (darkBand && (!wordmark || !selfContained.has(id))) {
    c.shadowColor = '#ffffff'
    // Very wide marks can be only a few strokes high at phone size.
    // Bound the outline by the available space between rows.
    const radius = Math.min(dh / 24, 2)
    for (let step = 0; step < 8; step++) {
      const angle = (step * Math.PI) / 4
      // Cast just the silhouette from off-canvas so translucent pixels
      // of the actual mark are composited only once.
      c.shadowOffsetX = c.canvas.width + Math.cos(angle) * radius
      c.shadowOffsetY = Math.sin(angle) * radius
      c.drawImage(image, dx - 1200, dy, dw, dh)
    }
    c.shadowColor = 'transparent'
    c.drawImage(image, dx, dy, dw, dh)
  } else c.drawImage(image, dx, dy, dw, dh)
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
  const headerY = top / 2 - 30
  text(title, 30, headerY, 70, ink, 440, 'left', 900)
  if (sample) {
    box(474, headerY - 28, 106, 56, 24, surface)
    text('示意', 527, headerY, 36, muted)
  }
  const signature = posterAuthor(author) || '匿名'
  const signatureWidth = sample ? 514 : 600
  const signatureSize = Math.min(50, signatureWidth / Math.max(1, Array.from(signature).length))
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

  const left = 182,
    right = width - left
  // An overlapping site is counted under its parent domain, not missing.
  const incomplete = rows.filter(
    (row) => (row.web === null && !row.overlaps) || row.yt === null || row.used < row.total,
  )
  const note = !incomplete.length
    ? '所選媒體流量占比估算'
    : data.web.count || data.yt.count
      ? '占比估算 · ' + incomplete.length + ' 家資料不全'
      : '所選媒體流量資料暫缺'
  text('網站流量', left, top - 42, 46, ink)
  text(note, 600, top - 42, 46, muted, 510)
  text('YT 觀看量', right, top - 42, 46, ink, 202)
  const height = bottom - top

  // Only bar lengths follow share. Percentages sit on the corresponding
  // stance row so that large shares cannot be mistaken for another outlet.
  function stack(x: number, metric: Spectrum['web']) {
    const w = 106
    c.save()
    c.beginPath()
    c.roundRect(x, top, w, height, 18)
    c.clip()
    if (!metric.sum) {
      box(x, top, w, height, 0, surface)
      text('—', x + w / 2, top + height / 2, 46, muted)
    }
    let y = top
    metric.shares.forEach(({ percent }, i) => {
      if (!percent) return
      const h = (height * percent) / 100
      c.fillStyle = colors[i]
      c.fillRect(x, y, w, h)
      y += h
    })
    c.restore()
  }
  stack(26, data.web)
  stack(width - 132, data.yt)
  const gradient = c.createLinearGradient(0, top, 0, bottom)
  // Match the exact bar colors behind each group. Blend only near the seams.
  let offset = 0
  groups.forEach((g, i) => {
    const blend = Math.min(34, g.height / 3)
    gradient.addColorStop((offset + blend) / height, colors[i])
    offset += g.height
    gradient.addColorStop((offset - blend) / height, colors[i])
  })
  const inset = 152
  box(inset, top, width - inset * 2, height, 26, gradient)
  // Expose the five bands and the first occupied row for the magnifier.
  // These fractions never change the exported artwork.
  let focus: { y: number; top: number; bottom: number } | undefined
  let y = top
  groups.forEach(({ compact, height, lines, rowHeight }, i) => {
    const start = fixed ? (height - lines.length * rowHeight) / 2 + 26 : 70
    const lineY = y + (lines.length ? start - 30 : height / 2)
    text(labels[i], 600, lineY, 52, contrast[i], 300, 'center', 800)
    if (lines.length) {
      text(percentText(data.web.shares[i].percent), 254, lineY, 50, contrast[i], 184, 'center', 800)
      text(percentText(data.yt.shares[i].percent), 946, lineY, 50, contrast[i], 184, 'center', 800)
    }
    // A short final line shouldn't make an outlet look more important.
    // Use one centred column grid throughout a band of full names.
    const uniform = lines.every((line) => line.every((m) => full.has(m.id)))
    const columns = uniform ? Math.max(0, ...lines.map((line) => line.length)) : 0
    const columnWidth = columns > 1 ? (760 - (columns - 1) * (columns > 2 ? 10 : 16)) / columns : 608
    lines.forEach((batch, j) => {
      const cy = y + start + rowHeight * (j + 0.5)
      focus ??= {
        y: cy / logicalHeight,
        top: top / logicalHeight,
        bottom: bottom / logicalHeight,
      }
      const tileH = fixed ? Math.min(rowHeight - 8, 128) : Math.min(rowHeight - 14, 112)
      const gap = compact ? 22 : batch.length > 2 ? 10 : 16
      const wideCount = batch.filter((m) => full.has(m.id)).length
      const square = Math.min(tileH, (760 + gap) / (batch.length + wideCount) - gap)
      const wideWidth =
        (760 - gap * (batch.length - 1) - square * (batch.length - wideCount)) / Math.max(1, wideCount)
      const sizes = batch.map(({ id }) => {
        if (!full.has(id)) return fixed ? square : tileH
        if (uniform) return columnWidth
        // A lone wordmark can use the middle of the band at its natural aspect ratio.
        return batch.length === 1 ? 608 : Math.min(372, wideWidth)
      })
      // In dense rows, give unused width from shorter marks to wide ones.
      // Scale still uses the original aspect ratio of each image.
      if (!uniform && fixed && batch.length > 2 && wideCount > 1) {
        const natural = batch.map(({ id }, k) => {
          const mark = marks.get(id)
          return mark?.wordmark ? (tileH * mark.image.naturalWidth) / mark.image.naturalHeight : sizes[k]
        })
        const spare = sizes.reduce((sum, w, k) => sum + Math.max(0, w - natural[k]), 0)
        const excess = natural.reduce((sum, w, k) => sum + Math.max(0, w - sizes[k]), 0)
        if (excess > 0 && spare > 0) {
          const fraction = Math.min(1, spare / excess)
          sizes.forEach((w, k) => {
            sizes[k] = Math.min(w, natural[k]) + Math.max(0, natural[k] - w) * fraction
          })
        }
      }
      let left = 600 - (sizes.reduce((s, w) => s + w, 0) + gap * (batch.length - 1)) / 2
      batch.forEach(({ name, id }, k) => {
        const w = sizes[k]
        const x = left + w / 2
        const mark = marks.get(id)
        const wide = full.has(id)
        const pad = fixed ? 4 : 10
        const fontSize = Math.min(42, tileH * 0.85)
        let textStart = left + pad
        let textEnd = left + w - pad
        if (mark) {
          const { image, wordmark } = mark
          const withName = wide && !wordmark
          const limit = withName ? Math.min(w * 0.22, tileH) : w * 0.94
          // Squarer full marks are height-limited. Use the available row
          // height for their lettering while keeping the inter-row gutter.
          const limitH = fixed && wordmark && image.naturalWidth < image.naturalHeight * 2.5
            ? rowHeight - 8
            : tileH * 0.92
          const scale = Math.min(limit / image.naturalWidth, limitH / image.naturalHeight)
          const dw = image.naturalWidth * scale
          const dh = image.naturalHeight * scale
          // Center a short fallback name with its icon, even in a wide singleton row.
          if (withName && Array.from(name).length <= 7) {
            c.font = '700 ' + fontSize + 'px ' + family
            const margin = Math.max(0, (textEnd - textStart - dw - pad - c.measureText(name).width) / 2)
            textStart += margin
            textEnd -= margin
          }
          const dx = withName ? textStart : x - dw / 2
          c.save()
          if (!wordmark) {
            c.beginPath()
            c.roundRect(dx, cy - dh / 2, dw, dh, Math.min(15, dh / 6))
            c.clip()
          }
          c.imageSmoothingQuality = 'high'
          drawMark(c, mark, id, contrast[i] === '#ffffff', dx, cy - dh / 2, scale, limit, limitH)
          c.restore()
          if (withName) textStart = dx + dw + pad
        }
        if (!mark || (wide && !mark.wordmark)) {
          const available = textEnd - textStart
          const center = textStart + available / 2
          const chars = Array.from(name)
          if (chars.length > 7 && /[一-龥]/.test(name) && available < 310) {
            // Keep the Latin brand on one line in a two-line text label.
            const split = name.search(/(?<=[a-z0-9])(?=[一-龥])/i)
            const cut =
              name.indexOf(' ') > 0 ? name.indexOf(' ') : split > 0 ? split : Math.ceil(chars.length / 2)
            const size = Math.min(31, tileH / 2.25)
            text(chars.slice(0, cut).join(''), center, cy - size * 0.55, size, contrast[i], available)
            text(chars.slice(cut).join('').trim(), center, cy + size * 0.55, size, contrast[i], available)
          } else text(name, center, cy, fontSize, contrast[i], available)
        }
        left += w + gap
      })
    })
    y += height
  })
  const baseline = bottom + frame.footer / 2
  text('Lean', 30, baseline, 52, ink, 154, 'left', 900)
  box(30 + c.measureText('Lean').width + 5, baseline + 7, 14, 14, 7, '#ff793e')
  text('換你標註', 704, baseline, 44, muted, 186, 'right')
  c.beginPath()
  c.moveTo(728, baseline)
  c.lineTo(768, baseline)
  c.moveTo(754, baseline - 14)
  c.lineTo(768, baseline)
  c.lineTo(754, baseline + 14)
  c.stroke()
  text(host, 1170, baseline, 48, ink, 382, 'right', 800)
  return focus ?? { y: 0, top: 0, bottom: 1 }
}
