import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { X } from 'lucide-react'
import { useSheetBack } from './useSheetBack'

// At phone sizes the default canvas sampler drops strokes from thin logos.
// Only resample when the export is more than twice the physical display size.
// The source canvas stays intact for zoom, accessibility and PNG export.
function useThumbnail(source: RefObject<HTMLCanvasElement | null>, ready: boolean, version: string) {
  const thumbnail = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const image = thumbnail.current
    const canvas = source.current
    if (!canvas || !image || !ready || !window.ResizeObserver) return
    const resize = () => {
      image.hidden = true
      const width = Math.round(canvas.clientWidth * window.devicePixelRatio)
      if (width === 0 || width * 2 >= canvas.width) return
      const small = document.createElement('canvas')
      small.width = width
      small.height = Math.round((width * canvas.height) / canvas.width)
      const ctx = small.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(canvas, 0, 0, small.width, small.height)
      image.width = canvas.clientWidth
      image.height = canvas.clientHeight
      image.style.left = canvas.offsetLeft + 'px'
      image.style.top = canvas.offsetTop + 'px'
      image.style.borderRadius = getComputedStyle(canvas).borderRadius
      try {
        image.src = small.toDataURL()
      } catch {
        // The original remains visible if the browser blocks canvas readback.
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    observer.observe(canvas.parentElement!)
    return () => {
      observer.disconnect()
      image.hidden = true
      image.removeAttribute('src')
    }
  }, [source, ready, version])
  return (
    <img
      ref={thumbnail}
      alt=""
      hidden
      style={{ position: 'absolute', pointerEvents: 'none' }}
      onLoad={(event) => { event.currentTarget.hidden = false }}
    />
  )
}

// On stacked layouts the top of the artwork scrolls offscreen while typing.
// Copy only that strip from the actual export, including its type and colours.
export function SignatureStrip({
  source,
  height,
  ready,
}: {
  source: RefObject<HTMLCanvasElement | null>
  height: number
  ready: boolean
}) {
  const strip = useRef<HTMLCanvasElement>(null)
  // A soft keyboard can resize only the visual viewport, after autofocus.
  // Move just enough to keep the signature and its printed preview together.
  useEffect(() => {
    const preview = strip.current!
    const field = preview.parentElement!.querySelector('input')!
    const dialog = field.closest('dialog')
    const viewport = window.visualViewport
    let frame = 0
    function reveal() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (field !== document.activeElement || !preview.offsetHeight || (viewport && viewport.scale > 1.01))
          return
        const saved = field.closest('.live-saved')
        const card = saved?.querySelector('.round-poster')
        const pinned =
          card && getComputedStyle(card).position === 'sticky' ? card.getBoundingClientRect().bottom : 0
        const top =
          Math.max(
            viewport?.offsetTop ?? 0,
            dialog?.querySelector('.pl-head')?.getBoundingClientRect().bottom ?? 0,
            pinned,
          ) + 6
        const bottom =
          Math.min(
            (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight),
            dialog?.getBoundingClientRect().bottom ?? innerHeight,
          ) - 8
        const hint = field.nextElementSibling?.getBoundingClientRect().bottom
        const fieldEnd = field.getBoundingClientRect().bottom
        // Include the privacy hint unless the soft keyboard leaves room only for the field.
        const heading = preview.getBoundingClientRect().top
        const end = hint && hint - heading <= bottom - top ? hint : fieldEnd
        const extra = end - bottom
        // If the controls fit, keep download and copy clear of the pinned poster.
        const controls = saved?.querySelectorAll(
          '.round-export .pl-buttons, .round-share, .tl-custom summary',
        )
        const first =
          controls &&
          Array.from(controls, (el) => el.getBoundingClientRect().top).find(
            (y) => y > 0 && end - y <= bottom - top,
          )
        const above = (pinned && first !== undefined ? first : heading) - top
        if (extra > 0 || above < 0) (dialog ?? window).scrollBy(0, extra > 0 ? extra : above)
      })
    }
    reveal()
    field.addEventListener('focus', reveal)
    window.addEventListener('resize', reveal)
    viewport?.addEventListener('resize', reveal)
    return () => {
      cancelAnimationFrame(frame)
      field.removeEventListener('focus', reveal)
      window.removeEventListener('resize', reveal)
      viewport?.removeEventListener('resize', reveal)
    }
  }, [])
  useEffect(() => {
    const original = source.current
    const target = strip.current
    if (!target || !original || !ready) return
    target
      .getContext('2d')
      ?.drawImage(original, 0, 0, original.width, (original.width * height) / 1200, 0, 0, 1200, height)
  })
  return <canvas className="poster-heading" aria-hidden ref={strip} width={1200} height={height} />
}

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
  version = imageLabel,
}: {
  canvas: RefObject<HTMLCanvasElement | null>
  ready: boolean
  imageLabel: string
  report: (message: string) => void
  author?: string
  scale?: number
  centerTier?: boolean
  dense: boolean
  version?: string
  legend?: ReactNode
  picker?: RefObject<HTMLDetailsElement | null>
}) {
  const [enlarged, enlarge] = useState(false)
  const thumbnail = useThumbnail(canvas, ready, version)
  const [zoom, setZoom] = useState(false)
  const [tall, setTall] = useState(false)
  // Frame the 896px centre band including both percentages. A direct
  // tap on the image can still target a smaller detail at 2×.
  const [frameColumn, setFrameColumn] = useState(false)
  const factor = frameColumn ? 1.33 : scale
  const detail = useRef<HTMLCanvasElement>(null)
  const zoomButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  useSheetBack(enlarged, () => detail.current?.closest('dialog')?.close())
  const firstRow = useRef({ y: 0, top: 0, bottom: 1 })
  const zoomAt = useRef({ x: 0.5, y: 0.5, bands: false })
  function pointAt(event: MouseEvent<HTMLButtonElement | HTMLCanvasElement>) {
    const surface = event.target === canvas.current ? canvas.current! : event.currentTarget
    const { left, top, width, height } = surface.getBoundingClientRect()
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
    const tapped = event.target === canvas.current && event.detail > 0
    opener.current =
      event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : zoomButton.current
    const { height, width } = canvas.current!
    const fitWidth = ((window.innerHeight * 0.94 - 60) * width) / height
    const longChart = height > width * 1.8 && fitWidth < Math.min(window.innerWidth, 960) * 0.9
    // Spectrum cards have side bars to crop. The tier board uses the whole
    // width for outlets, so open it edge to edge unless a logo was tapped.
    const inline = event.currentTarget.classList.contains('round-poster')
    const magnify = dense || (inline && window.innerWidth < 768 && (!!picker || tapped))
    setTall(longChart)
    setFrameColumn(!!picker && magnify && !onPicture && !tapped && (inline || !longChart))
    if (!picker) {
      firstRow.current = { top: 150 / height, bottom: 1 - 96 / height, y: 0 }
      zoomAt.current = { x: centerTier ? 699 / 1200 : 0, y: 0, bands: scale < 2 || magnify }
      if (tapped && magnify) pointAt(event)
    } else if ((onPicture && !longChart) || tapped) pointAt(event)
    else
      zoomAt.current = {
        x: 0.5,
        y: longChart ? 0 : firstRow.current.y,
        bands: inline || !longChart,
      }
    setZoom(magnify || longChart)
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
        <b>
          {zoom || legend ? (
            <>
              <bdi>{author || '匿名'}</bdi>
              <small>{zoom ? '可拖移' : '完整圖卡'}</small>
            </>
          ) : '完整圖卡'}
        </b>
        <button className="pl-link sp-scale" onClick={() => setZoom(!zoom)}>
          {zoom ? '完整圖卡' : '放大 ' + factor + '×'}
        </button>
        <button aria-label="關閉放大圖卡" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>
          <X size={22} />
        </button>
      </div>
      {zoom && picker && (
        <div className="sp-traffic-head">
          <span>網站流量</span>
          <span>占比估算</span>
          <span>YT 觀看量</span>
        </div>
      )}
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
  return { enlarged, viewer, inspect, firstRow, zoomButton, thumbnail }
}
