import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { checkedLogo } from '../server/playLogos'
import { drawMark, markLayout, validMarkUrl, type ScaleEntry } from '../src/play/scalePoster'
import { ALL_MEDIA } from '../src/catalog'

it('accepts a versioned local wordmark but no remote URL or arbitrary query', () => {
  expect(validMarkUrl('/marks/udn.png?v=f23268def4f7')).toBe(true)
  expect(validMarkUrl('/media/udn.png')).toBe(true)
  for (const url of [
    'https://external.invalid/marks/udn.png',
    '/marks/udn.png?v=f23268def4f7&name=reader',
    '/marks/udn.png?v=old',
    '/marks/../udn.png',
  ]) expect(validMarkUrl(url)).toBe(false)
})

it('keeps the UDN smile in its original color and reverses only the name on dark bands', () => {
  const image = { naturalWidth: 640, naturalHeight: 126 } as HTMLImageElement
  for (const dark of [true, false]) {
    const parts: { start: number; end: number; color: string }[] = []
    const context = {
      canvas: { width: 1200 },
      shadowColor: '',
      drawImage(_: HTMLImageElement, x: number, _y: number, width: number) {
        parts.push({ start: x, end: x + width, color: context.shadowColor })
      },
    }
    drawMark(context as unknown as CanvasRenderingContext2D, { image, wordmark: true }, 'udn', dark, 0, 0, 1)
    expect(parts).toHaveLength(2)
    const [symbol, name] = parts
    // The join must stay in the transparent 18px gap.
    expect(symbol.start).toBe(0)
    expect(symbol.end).toBeGreaterThanOrEqual(126)
    expect(symbol.end).toBeLessThanOrEqual(144)
    expect(symbol.color).toBe('transparent')
    expect(name).toEqual({ start: symbol.end, end: 640, color: dark ? '#ffffff' : 'transparent' })
  }
})

it('allows wide marks only in the dedicated field and checks the asset digest', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAoAAAABSCAIAAABLxvJ5AAABHElEQVR42u3VMQEAAAjDMMC/56GAlyuR0KedpACAXyMBABgwABgwAGDAAGDAAIABA4ABAwAGDAAGDAAYMAAYMAAYMABgwABgwACAAQOAAQMABgwABgwAGDAAGDAAGDAAYMAAYMAAgAEDgAEDAAYMAAYMABgwABgwABgwAGDAAGDAAIABA4ABAwAGDAAGDAAYMAAYMAAYMABgwABgwACAAQOAAQMABgwABgwAGDAAGDAAGDAAYMAAYMAAgAEDgAEDAAYMAAYMABgwABgwABgwAGDAAGDAAIABA4ABAwAGDAAGDAAYMAAYMAAYMABgwABgwACAAQOAAQMABgwABgwAGDAAGDAAGDAAYMAAYMAAgAEDgAEDAAYMAAYMANwWsRADobRBj7IAAAAASUVORK5CYII=',
    'base64',
  )
  const hash = createHash('sha256').update(png).digest('hex')
  expect(checkedLogo(png, hash, true)).toBe(640)
  expect(() => checkedLogo(png, hash)).toThrow()
  expect(() => checkedLogo(png, 'wrong', true)).toThrow()
})

it('lays out the catalog once in answer order with compact, mixed or full names', () => {
  for (const step of [1, 2, 3, 5, 100]) {
    for (const distribute of [true, false]) {
      const rows: ScaleEntry[] = ALL_MEDIA.map(({ id, name }, i) => ({
        id,
        name,
        point: distribute ? ([0, 1, 2, 3, 4] as const)[i % 5] : 2,
      }))
      const full = new Set(rows.filter((_, i) => i % step === step - 1).map((m) => m.id))
      const layout = markLayout(rows, full)
      expect(layout.reduce((n, g) => n + g.height, 202 + 96)).toBeLessThanOrEqual(4096)
      layout.forEach(({ lines, compact }, i) => {
        expect(lines.flat()).toEqual(rows.filter((r) => r.point === i))
        for (const line of lines) {
          expect(line.reduce((n, r) => n + (full.has(r.id) ? 2 : 1), 0)).toBeLessThanOrEqual(compact ? 5 : 4)
        }
      })
    }
  }
})

it('fits every selected outlet in fixed frames, including one crowded band', () => {
  for (const format of ['4:5', '9:16'] as const) {
    for (const n of [1, 30, 61]) {
      for (const spread of [true, false]) {
        const rows: ScaleEntry[] = ALL_MEDIA.slice(0, n).map(({ id, name }, i) => ({
          id,
          name,
          point: spread ? ([0, 1, 2, 3, 4] as const)[i % 5] : 0,
        }))
        expect(rows).toHaveLength(n)
        for (const step of [1, 2, 3, 100]) {
          const full = new Set(rows.filter((_, i) => i % step === step - 1).map((m) => m.id))
          const layout = markLayout(rows, full, format)
          const total = layout.reduce((sum, group) => sum + group.height, 0)
          expect(total).toBeCloseTo(format === '4:5' ? 1500 - 170 - 76 : 1920 / 0.9 - 202 - 96)
          layout.forEach(({ lines, rowHeight, height }, point) => {
            expect(lines.flat()).toEqual(rows.filter((r) => r.point === point))
            expect(rowHeight).toBeGreaterThan(40)
            expect(height - lines.length * rowHeight).toBeGreaterThan(63)
          })
        }
      }
    }
  }
})
