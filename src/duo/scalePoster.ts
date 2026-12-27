import { labels, type Point } from './scale'

export type ScaleEntry = { id: string; name: string; point: Point }
const title = '我眼中的媒體'
const note = '個人觀察，非媒體立場定論，也不代表我的政治認同。'
const colors = ['#175ac7', '#2f76bb', '#53677e', '#118466', '#006d46']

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
  // Earlier cards and the newer spectrum use different captions for the same middle tick.
  const plain = input.replaceAll('\r\n', '\n').trim().replace(/　多元・兩邊相近$/gm, '　兩邊相近')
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

// Every selected outlet has one marker. Cap the bitmap below 4096px for mobile browsers.
export function scalePoster(canvas: HTMLCanvasElement, rows: ScaleEntry[], period: string) {
  if (!rows.length) throw Error('沒有可分享的觀察。')
  const width = 960
  const header = rows.length < 6 ? 384 : 316
  const pitch = Math.min(164, Math.floor((4096 - header - 166) / rows.length))
  if (pitch < 58) throw Error('請減少圖卡上的媒體數量。')
  const bottom = header + pitch * rows.length
  canvas.width = width
  canvas.height = bottom + 166
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('裝置無法繪圖。')
  const ink = '#102e36'
  const family = 'system-ui,"PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif'
  function write(
    s: string,
    x: number,
    y: number,
    size: number,
    color: string,
    maxWidth: number,
    align: CanvasTextAlign = 'left',
    weight = 700,
  ) {
    ctx!.font = `${weight} ${size}px ${family}`
    ctx!.fillStyle = color
    ctx!.textAlign = align
    ctx!.textBaseline = 'middle'
    ctx!.fillText(s, x, y, maxWidth)
  }
  function dot(x: number, y: number, r: number, color: string) {
    ctx!.beginPath()
    ctx!.arc(x, y, r, 0, Math.PI * 2)
    ctx!.fillStyle = color
    ctx!.fill()
  }
  const sky = ctx.createLinearGradient(0, 0, width, header)
  sky.addColorStop(0, '#153975')
  sky.addColorStop(1, '#005c50')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, canvas.height)
  const offset = header - 316
  write('Lean', 42, 49, 44, 'white', 120)
  dot(170, 60, 7, '#ff9862')
  write('近 28 天的台灣政治報導', 200, 49, 29, '#d0f9f1', 480, 'left', 500)
  write(title, 36, 133 + offset / 2, 76, 'white', 580)
  write(period, 44, 208 + offset, 34, '#d0f9f1', 555, 'left', 500)
  // A tiny fingerprint of the selected ratings. The ticks below are the readable version.
  const gradient = ctx.createLinearGradient(644, 0, 918, 0)
  gradient.addColorStop(0, '#75aaff')
  gradient.addColorStop(0.5, '#deecff')
  gradient.addColorStop(1, '#75edb2')
  const counts = labels.map((_, i) => rows.filter((r) => r.point === i).length)
  const peak = Math.max(...counts)
  counts.forEach((n, i) => {
    const h = 6 + (n * 103) / peak
    ctx.fillStyle = gradient
    ctx.fillRect(644 + i * 57, 151 + offset / 2 - h, 43, h)
  })
  write(`已標記 ${rows.length} 家`, 780, 202 + offset / 2, 34, '#fff', 320, 'center')
  const first = 396,
    step = 87
  write('媒體', 40, header - 34, 30, '#d0f9f1', 270)
  write('偏藍', first, header - 34, 30, '#abcfff', 80, 'center')
  write('相近', first + 2 * step, header - 34, 30, 'white', 80, 'center')
  write('偏綠', first + 4 * step, header - 34, 30, '#a2ffd7', 80, 'center')
  write('我的觀察', 920, header - 34, 30, '#d0f9f1', 145, 'right')
  const track = ctx.createLinearGradient(first, 0, first + step * 4, 0)
  track.addColorStop(0, '#9abbf4')
  track.addColorStop(0.5, '#ccd9de')
  track.addColorStop(1, '#7ddbbf')
  rows.forEach(({ name, point }, i) => {
    const y = header + (i + 0.5) * pitch
    ctx.fillStyle = i % 2 ? '#f1f7f7' : '#fff'
    ctx.fillRect(0, header + i * pitch, width, pitch)
    write(name, 40, y, Math.min(41, pitch * 0.57), ink, 314)
    ctx.fillStyle = track
    ctx.fillRect(first, y - 3, step * 4, 6)
    labels.forEach((_, k) => dot(first + k * step, y, 6, colors[k]))
    const x = first + point * step
    const radius = Math.min(26, pitch * 0.29)
    dot(x, y, radius + 5, 'white')
    dot(x, y, radius, colors[point])
    dot(x, y, radius * 0.4, 'white')
    write(labels[point], 920, y, Math.min(34, pitch * 0.54), colors[point], 142, 'right')
  })
  write('換你了，哪一家跟我看法最不同？', 38, bottom + 55, 46, '#fff', 875)
  write(note, 41, bottom + 121, 32, '#d0f9f1', 875, 'left', 500)
}
