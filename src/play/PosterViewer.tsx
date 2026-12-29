import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { useSheetBack } from './useSheetBack'

// Inspect a copy of the exported pixels. Dense posters open on their first
// rows. A tap on the spectrum preview still targets that exact spot.
export function usePosterViewer({
  canvas,
  ready,
  imageLabel,
  report,
  author,
  picker,
  legend,
  scale = 2,
  centerTier = false,
  dense,
}: {
  canvas: RefObject<HTMLCanvasElement | null>
  ready: boolean
  imageLabel: string
  report: (message: string) => void
  author?: string
  scale?: number
  centerTier?: boolean
  dense: boolean
  legend?: ReactNode
  picker?: RefObject<HTMLDetailsElement | null>
}) {
  const [enlarged, enlarge] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [tall, setTall] = useState(false)
  // On a dense stance card the middle 760 of 1200 pixels contain every logo.
  // Frame that column on open, keeping a direct tap free to target any detail.
  const [frameColumn, setFrameColumn] = useState(false)
  const factor = frameColumn ? 1.5 : scale
  const detail = useRef<HTMLCanvasElement>(null)
  const zoomButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  useSheetBack(enlarged, () => detail.current?.closest('dialog')?.close())
  const firstRow = useRef({ y: 0, top: 0, bottom: 1 })
  const zoomAt = useRef({ x: 0.5, y: 0.5, bands: false })
  function pointAt(event: MouseEvent<HTMLButtonElement | HTMLCanvasElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    const y = (event.clientY - top) / height
    zoomAt.current = {
      x: (event.clientX - left) / width,
      y,
      bands: y >= firstRow.current.top && y <= firstRow.current.bottom,
    }
  }
  function inspect(event: MouseEvent<HTMLButtonElement | HTMLCanvasElement>) {
    if (!ready) return
    const onPicture = event.currentTarget instanceof HTMLCanvasElement
    opener.current =
      event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : zoomButton.current
    const { height, width } = canvas.current!
    const fitWidth = ((window.innerHeight * 0.94 - 60) * width) / height
    const longChart = height > width * 1.8 && fitWidth < Math.min(window.innerWidth, 960) * 0.9
    setTall(longChart)
    setFrameColumn(!!picker && dense && !onPicture && !longChart)
    if (!picker) {
      firstRow.current = { top: 150 / height, bottom: 1 - 96 / height, y: 0 }
      zoomAt.current = { x: centerTier ? 699 / 1200 : 0, y: 0, bands: scale < 2 || dense }
    } else if (onPicture && !longChart) pointAt(event)
    else
      zoomAt.current = {
        x: 0.5,
        y: longChart ? 0 : firstRow.current.y,
        bands: !longChart,
      }
    setZoom(dense || longChart)
    enlarge(true)
  }
  useLayoutEffect(() => {
    const original = canvas.current
    const copy = detail.current
    if (!original || !copy) return
    copy.width = original.width
    copy.height = original.height
    const context = copy.getContext('2d')
    if (!context) {
      enlarge(false)
      report('無法放大，請下載圖片查看。')
      return
    }
    context.drawImage(original, 0, 0)
    copy.parentElement!.style.setProperty('--aspect', String(original.width / original.height))
    const dialog = copy.closest('dialog')!
    dialog.showModal()
  }, [enlarged])
  useLayoutEffect(() => {
    const copy = detail.current
    if (!copy || !zoom) return
    const area = copy.parentElement!
    area.focus({ preventScroll: true })
    const { x, y, bands } = zoomAt.current
    const { top, bottom } = bands ? firstRow.current : { top: 0, bottom: 1 }
    // Start the magnifier within the five bands, with no fragments of the
    // heading or footer. A tap on the picture centres that exact spot instead.
    area.style.setProperty('--detail-scale', String(factor))
    area.style.setProperty('--detail-aspect', String(copy.width / (copy.height * factor * (bottom - top))))
    const pinned = copy.nextElementSibling?.clientWidth ?? 0
    area.scrollLeft = copy.clientWidth * x - (area.clientWidth + pinned) / 2
    area.scrollTop = Math.max(
      copy.clientHeight * top,
      Math.min(copy.clientHeight * bottom - area.clientHeight, copy.clientHeight * y - area.clientHeight / 2),
    )
  }, [zoom, factor])
  const viewer = enlarged && (
    <dialog
      className="sp-enlarged"
      aria-label="放大圖卡"
      onCancel={(e) => e.stopPropagation()}
      onClose={() => {
        setZoom(false)
        enlarge(false)
        opener.current?.focus({ preventScroll: true })
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close()
      }}
    >
      <div className="pl-row pl-head">
        <b>{zoom ? (author ? '署名' : '匿名') + ' · 可拖移' : '完整圖卡'}</b>
        <button className="pl-link sp-scale" onClick={() => setZoom(!zoom)}>
          {zoom ? '完整圖卡' : tall ? '符合寬度' : '放大 ' + factor + '×'}
        </button>
        <button aria-label="關閉放大圖卡" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>
          <X size={22} />
        </button>
      </div>
      <div
        className="sp-pan"
        data-zoom={zoom}
        data-tall={tall}
        tabIndex={zoom ? 0 : undefined}
        role="region"
        aria-label="捲動查看完整圖卡"
      >
        <canvas
          ref={detail}
          onPointerDown={(event) => {
            pan.current = null
            // Keep native touch scrolling. A mouse needs an explicit grab.
            if (!zoom || event.pointerType !== 'mouse' || event.button !== 0) return
            const area = event.currentTarget.parentElement!
            pan.current = {
              x: event.clientX,
              y: event.clientY,
              left: area.scrollLeft,
              top: area.scrollTop,
              moved: false,
            }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const start = pan.current
            if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            const dx = start.x - event.clientX,
              dy = start.y - event.clientY
            if (!start.moved && Math.hypot(dx, dy) < 6) return
            start.moved = true
            event.currentTarget.parentElement!.scrollTo(start.left + dx, start.top + dy)
          }}
          onClick={(event) => {
            if (pan.current?.moved) return
            if (!zoom) {
              pointAt(event)
              setFrameColumn(false)
            }
            setZoom(!zoom)
          }}
          role="img"
          aria-label={imageLabel}
        />
        {zoom && legend}
      </div>
    </dialog>
  )
  return { enlarged, viewer, inspect, firstRow, zoomButton }
}
