import { describe, expect, it } from 'vitest'
import { cardText, drawCard } from '../src/card'
import { QUESTION } from '../src/model'

const period = '2026/01/01 – 2026/01/28'
const row = { name: '範例日報', labels: ['偏藍', '偏綠'] }

// The recorder uses a full em for each character so line breaks are deterministic.
function recordingCanvas() {
  const lines: { text: string; left: number; right: number; y: number }[] = []
  const ctx = {
    font: '',
    textAlign: 'left',
    measureText(text: string) {
      const size = Number(this.font.match(/(\d+)px/)?.[1])
      return { width: Array.from(text).length * size }
    },
    fillText(text: string, x: number, y: number, maxWidth = Infinity) {
      const width = Math.min(this.measureText(text).width, maxWidth)
      const left = this.textAlign === 'right' ? x - width : x
      lines.push({ text, left, right: left + width, y })
    },
    fillRect() {}, beginPath() {}, moveTo() {}, quadraticCurveTo() {},
    arc() {}, roundRect() {}, fill() {},
  }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  return { canvas, lines }
}

describe('personal share card', () => {
  it('exports only selected names and labels, with context in both formats', () => {
    const { canvas, lines } = recordingCanvas()
    const selected = { ...row, id: 'private-id', notes: '未勾選的資料' }
    drawCard(canvas, [selected], period)
    for (const output of [cardText([selected], period), lines.map(l => l.text).join('')]) {
      for (const phrase of [period, QUESTION, row.name, '偏藍、偏綠', '我的觀察', '政黨認同', '媒體評級']) {
        expect(output).toContain(phrase)
      }
      expect(output).not.toMatch(/private-id|未勾選的資料/)
    }
  })

  it('clears the previous bitmap and text when all items are deselected', () => {
    const { canvas } = recordingCanvas()
    drawCard(canvas, [row], period)
    expect(canvas.height).toBeGreaterThan(0)
    drawCard(canvas, [], period)
    expect(canvas.height).toBe(0)
    expect(cardText([], period)).toBe('')
  })

  it('fits one to eight media and wraps long names and labels without truncation', () => {
    const long = { name: '很長的新聞媒體名稱'.repeat(4), labels: ['多個觀點'.repeat(9)] }
    const { canvas: shortCanvas } = recordingCanvas()
    drawCard(shortCanvas, [row], period)
    const { canvas, lines } = recordingCanvas()
    drawCard(canvas, [...Array(7).fill(row), long], period)
    expect(canvas.width).toBe(1080)
    expect(canvas.height).toBeGreaterThan(shortCanvas.height)
    const text = lines.map(line => line.text).join('')
    expect(text).toContain(long.name)
    expect(text).toContain(long.labels[0])
    for (const { left, right, y } of lines) {
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(canvas.width)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(canvas.height)
    }
  })

  it('offers plain text even if the device cannot create a canvas context', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement
    expect(() => drawCard(canvas, [row], period)).toThrow('純文字')
    expect(cardText([row], period)).toContain(row.name)
  })
})
