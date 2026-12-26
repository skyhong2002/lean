import { QUESTION } from './model'

/** Only the rows explicitly selected for sharing belong here. */
export type CardRow = { name: string; labels: readonly string[] }

// Bound bitmap size on mobile. Keep drawing, plain text and native sharing on the same page.
export const CARD_SIZE = 8
export function cardPage(rows: readonly CardRow[], requested: number) {
  const count = Math.max(1, Math.ceil(rows.length / CARD_SIZE))
  const index = Math.min(Math.max(requested, 0), count - 1)
  return { index, count, items: rows.slice(index * CARD_SIZE, (index + 1) * CARD_SIZE) }
}

const title = '我眼中的媒體'
const note = '僅代表我的觀察，不代表我的政黨認同或媒體評級。'

export function cardText(rows: readonly CardRow[], period: string): string {
  if (!rows.length) return ''
  return [
    `Lean ｜ ${title}`,
    period,
    QUESTION,
    '',
    ...rows.map(({ name, labels }) => `${name}　${labels.join('、')}`),
    '',
    note,
  ].join('\n')
}

const width = 1080
const margin = 64
const inner = width - margin * 2
const ink = '#18181B'
const accent = '#C2410C'
const paper = '#FFFFFF'
const gold = '#FDBA74'
const family = '"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", sans-serif'
const nameFont = `700 44px ${family}`
const labelFont = `700 38px ${family}`
const questionFont = `500 33px ${family}`

type Context = CanvasRenderingContext2D

// Chinese names and some Latin brand names contain no word separators.
function wrap(ctx: Context, text: string, max: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const char of text) {
    if (line && ctx.measureText(line + char).width > max) {
      lines.push(line)
      line = ''
    }
    line += char
  }
  if (line) lines.push(line)
  return lines
}

function drawEye(ctx: Context) {
  ctx.fillStyle = ink
  ctx.beginPath()
  ctx.moveTo(786, 204)
  ctx.quadraticCurveTo(884, 62, 1010, 174)
  ctx.quadraticCurveTo(905, 314, 786, 204)
  ctx.fill()
  for (const [x, y, radius, color] of [
    [898, 189, 54, paper],
    [898, 189, 44, accent],
    [886, 187, 22, ink],
    [878, 178, 9, paper],
    [978, 114, 12, gold],
    [810, 135, 7, accent],
  ] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function drawCard(canvas: HTMLCanvasElement, rows: readonly CardRow[], period: string): void {
  // Reset the previous bitmap first, even if the new selection is empty.
  canvas.width = rows.length ? width : 0
  canvas.height = 0
  if (!rows.length) return
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('裝置無法產生圖片，請改用純文字。')

  // Measure with the same local fonts used for drawing. Resizing resets the context.
  ctx.font = questionFont
  const question = ctx.measureText(QUESTION).width <= inner
    ? [QUESTION]
    : QUESTION.split(/(?<=，)/).flatMap(part => wrap(ctx, part, inner))
  const top = 297 + question.length * 52
  const content = rows.map(row => {
    ctx.font = nameFont
    const names = wrap(ctx, row.name, 420)
    ctx.font = labelFont
    const labels = wrap(ctx, row.labels.join('、'), inner - 452 - 48)
    const height = Math.max(names.length * 58, labels.length * 52 + 24) + 36
    return { names, labels, height }
  })
  const footer = top + content.reduce((sum, row) => sum + row.height, 0) + 32
  if (footer + 116 > 4096) throw new Error('圖卡過長，請減少勾選家數或改用純文字。')
  canvas.height = footer + 116
  ctx.textBaseline = 'middle'
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, width, canvas.height)

  ctx.fillStyle = accent
  ctx.font = 'italic 900 63px Arial, sans-serif'
  ctx.fillText('Lean', margin, 65)
  ctx.textAlign = 'right'
  ctx.font = `600 33px ${family}`
  ctx.fillText(period, width - margin, 65, inner - 210)
  ctx.textAlign = 'left'
  ctx.fillStyle = gold
  ctx.fillRect(margin, 214, 528, 24)
  ctx.fillStyle = ink
  ctx.font = `900 88px ${family}`
  ctx.fillText(title, margin, 187)
  drawEye(ctx)

  ctx.font = questionFont
  ctx.fillStyle = '#52525B'
  question.forEach((line, i) => ctx.fillText(line, margin, 292 + i * 52))

  let y = top
  for (const { names, labels, height } of content) {
    const mid = y + height / 2
    ctx.fillStyle = '#E4E4E7'
    ctx.fillRect(margin, y, inner, 2)
    ctx.fillStyle = ink
    ctx.font = nameFont
    names.forEach((line, i) => ctx.fillText(line, margin, mid + (i - (names.length - 1) / 2) * 58))

    ctx.font = labelFont
    const boxWidth = Math.max(...labels.map(line => ctx.measureText(line).width), 0) + 48
    const boxHeight = labels.length * 52 + 24
    const left = width - margin - boxWidth
    ctx.fillStyle = '#FFF2E5'
    ctx.beginPath()
    ctx.roundRect(left, mid - boxHeight / 2, boxWidth, boxHeight, 18)
    ctx.fill()
    ctx.fillStyle = accent
    labels.forEach((line, i) => ctx.fillText(line, left + 24, mid + (i - (labels.length - 1) / 2) * 52))
    y += height
  }

  ctx.fillStyle = accent
  ctx.fillRect(0, footer, width, 116)
  ctx.fillStyle = paper
  ctx.font = `600 36px ${family}`
  ctx.fillText(note, margin, footer + 58, inner)
}
