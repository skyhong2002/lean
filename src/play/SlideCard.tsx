import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Check, Newspaper, SkipForward, MoveHorizontal } from 'lucide-react'
import { bundle, Logo } from './Logo'
import { paleMarks } from './scalePoster'
import { labels, outletScope, type Point, type ScaleProps } from './scale'
import './SlideCard.css'

const clamp = (n: number) => Math.max(0, Math.min(4, n))
const snap = (n: number) => (2 + Math.sign(n - 2) * Math.round(Math.abs(clamp(n) - 2))) as Point
const levels = [0, 1, 2, 3, 4] as const
const midpointHint = '點下方「立場多元」'

export default function SlideCard(props: ScaleProps) {
  const lastTap = useRef<{ id: string; point: Point | 'skip'; time: number } | undefined>(undefined)
  const stage = useRef<HTMLDivElement>(null)
  const [zoomed, setZoomed] = useState(false)
  useLayoutEffect(() => {
    // Stop a horizontal fling from swallowing the next tap in mobile Chrome.
    // Keep vertical scroll, multi-touch zoom and panning a magnified page native.
    const root = stage.current!
    let start: Touch | undefined
    function touchStart(e: TouchEvent) {
      start =
        e.touches.length === 1 && (e.target as Element).closest('.slide-deck, .slide-scale, h1')
          ? e.touches[0]
          : undefined
    }
    function touchMove(e: TouchEvent) {
      if (!start || !e.cancelable || e.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1.01)
        return
      const finger = e.touches[0]
      if (
        Math.abs(finger.clientX - start.clientX) >
        Math.max(12, Math.abs(finger.clientY - start.clientY) * 1.2)
      )
        e.preventDefault()
    }
    root.addEventListener('touchstart', touchStart, { passive: true })
    root.addEventListener('touchmove', touchMove, { passive: false })
    return () => {
      root.removeEventListener('touchstart', touchStart)
      root.removeEventListener('touchmove', touchMove)
    }
  }, [])
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const check = () => setZoomed(viewport.scale > 1.01)
    check()
    viewport.addEventListener('resize', check)
    return () => viewport.removeEventListener('resize', check)
  }, [])
  return (
    <div className="pl-stage" data-zoomed={zoomed} ref={stage}>
      <Card
        key={props.current.id}
        {...props}
        repeated={(point, time) => {
          // A rejected tap must not extend the guard into the next deliberate answer.
          const last = lastTap.current
          const id = props.current.id
          // Skipping several unfamiliar outlets is faster than rating them.
          const guard = last?.point !== point ? 165 : point === 'skip' ? 235 : 300
          if (last && last.id !== id && time - last.time < guard) return true
          lastTap.current = { id, point, time }
          return false
        }}
        advance={(value, keyboard) => {
          if (keyboard || lastTap.current?.id !== props.current.id) lastTap.current = undefined
          props.rate(props.current.id, value)
          props.next(props.current.id, value)
        }}
      />
    </div>
  )
}

function Card({
  current,
  picker,
  clear,
  correction,
  removesFromCard,
  editingSkip,
  ratings,
  repeated,
  advance,
  news,
}: ScaleProps & {
  repeated: (point: Point | 'skip', time: number) => boolean
  advance: (value: Point | 'skip', keyboard: boolean) => void
}) {
  const { id, name } = current
  const row = bundle.rows.find((r) => r.id === id)!
  const answer = ratings[id]
  const saved = typeof answer === 'number' ? answer : undefined
  const [hint, showHint] = useState('')
  const tipTimer = useRef<number | undefined>(undefined)
  useLayoutEffect(() => () => window.clearTimeout(tipTimer.current), [])
  function tip(message: string) {
    showHint(message)
    window.clearTimeout(tipTimer.current)
    tipTimer.current = window.setTimeout(() => showHint(''), 1600)
  }
  const [drift, setDrift] = useState<number>()
  const [hintBottom, setHintBottom] = useState<number>()
  const [preview, move] = useState<number>()
  const [keyboardPreview, highlight] = useState(false)
  const cancel = drift !== undefined && preview === undefined
  const separateTip = hint === midpointHint && answer === undefined
  const articleStart = useRef<{ x: number; y: number } | undefined>(undefined)
  const drag = useRef<{
    pointer: number
    x: number
    y: number
    rail: boolean
    dragged: boolean
    bottom?: number
  } | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const grip = useRef<HTMLSpanElement>(null)
  const moving = preview !== undefined
  const selected = preview === undefined ? saved : snap(preview)
  const position = preview ?? saved ?? 2

  function track(e: PointerEvent, showMotion = false) {
    const start = drag.current
    if (!start || start.pointer !== e.pointerId || !rail.current) return
    const dx = e.clientX - start.x
    const dy = Math.abs(e.clientY - start.y)
    const { left, width } = rail.current.getBoundingClientRect()
    // Ignore fractional layout rounding at the exact left/right threshold.
    const centre = Math.round(2 * left + width) / 2
    const near = Math.max(46, width / 10)
    const startedInCentre = Math.abs(start.x - centre) <= width / 10
    // Swiping the card uses distance. On the scale the finger points to
    // a colour, regardless of where on the handle the gesture started.
    const offset = e.clientX - centre
    if (showMotion && (Math.abs(dx) > 8 || drift !== undefined)) setDrift(start.rail ? offset : dx)
    if (start.rail) {
      const point = clamp(2 + (offset / width) * 5)
      if (dy > Math.max(12, Math.abs(dx))) return
      // Dragging the saved thumb back to its original colour cancels.
      // The colour buttons still accept an explicit tap on the same answer.
      if (e.currentTarget !== rail.current && snap(point) === saved) return
      const thumbOffset = (((saved ?? 2) - 2) * width) / 5
      const startedOnThumb =
        e.currentTarget !== rail.current && Math.abs(start.x - centre - thumbOffset) <= width / 10
      if (snap(point) === 2 && !(startedOnThumb && saved !== undefined)) {
        // The midpoint needs an explicit key tap or a drag from a saved answer.
        if (!startedInCentre || start.dragged || Math.abs(dx) >= 12 || e.currentTarget !== rail.current)
          return
      } else if (startedInCentre || startedOnThumb) {
        // Ignore a short nudge unless the finger reaches the adjacent
        // tick's touch target. Returning to the starting tick cancels.
        if (Math.abs(dx) < dy * 1.2) return
        const distance = Math.abs(offset - (startedOnThumb ? thumbOffset : 0))
        if (Math.round(Math.abs(dx)) < 32 && distance < width / 5 - 11) return
      }
      return point
    }
    if (Math.round(Math.abs(dx)) < near || Math.abs(dx) < dy * 1.2) return
    const strength = Math.min(2, Math.max(0.5, (Math.abs(dx) / width) * 5))
    return 2 + Math.sign(dx) * strength
  }

  function reset() {
    drag.current = null
    move(undefined)
    setDrift(undefined)
    setHintBottom(undefined)
  }

  function begin(e: PointerEvent<HTMLElement>) {
    if (drag.current || !e.isPrimary || e.button !== 0) return
    if ((window.visualViewport?.scale ?? 1) > 1.01) return
    // A mobile browser can retarget a touch in the gap to either neighbour.
    // Only start an answer inside the surface that received the event.
    const surface =
      e.currentTarget === rail.current ? (e.target as Element).closest('button') : e.currentTarget
    if (!surface) return
    const box = surface.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX >= box.right || e.clientY < box.top || e.clientY >= box.bottom)
      return
    highlight(false)
    showHint('')
    const handle = grip.current?.getBoundingClientRect()
    // Start the absolute-position gesture exactly at the visible track.
    // The white card always measures swipe distance, including on edits.
    const onRail =
      e.currentTarget === rail.current || !!(handle && e.clientY >= handle.top && e.clientY < handle.bottom)
    const card = grip.current?.parentElement?.getBoundingClientRect()
    // Anchor the badge by the rail. When starting close to the rail,
    // keep it above the thumb, including a slight upward arc.
    const near = handle && handle.top - e.clientY < 84
    const bottom = near ? card?.bottom : undefined
    // Leave enough space above the badge for the wordmark on short screens.
    if (card && handle?.height && (!near || e.clientY >= card.top + 145))
      setHintBottom(bottom ? Math.max(51, Math.round(bottom - e.clientY) + 26) : 51)
    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, rail: onRail, dragged: false, bottom }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (onRail) move(track(e))
  }

  const gesture = {
    onPointerDown: begin,
    onPointerMove: (e: PointerEvent) => {
      const start = drag.current
      if (start?.pointer !== e.pointerId) return
      const dx = Math.abs(e.clientX - start.x)
      if (hintBottom && start.bottom) {
        const up = Math.round(start.bottom - Math.max(e.clientY, start.y - 48)) + 22
        if (up > hintBottom) setHintBottom(up)
      }
      if (start.rail && dx >= 24) start.dragged = true
      const value = track(e, true)
      move(start.dragged && dx < 12 ? undefined : value)
    },
    onPointerUp: (e: PointerEvent) => {
      if (drag.current?.pointer !== e.pointerId) return
      if ((window.visualViewport?.scale ?? 1) > 1.01) return reset()
      const value = track(e)
      const tap = drag.current.rail && Math.abs(e.clientX - drag.current.x) < 12
      const returned = tap && drag.current.dragged
      if (
        e.currentTarget !== rail.current &&
        value === undefined &&
        drift === undefined &&
        Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) < 8
      ) {
        const scale = rail.current?.getBoundingClientRect()
        if (!drag.current.rail) tip('短滑稍偏，長滑更偏')
        else if (scale && Math.abs(e.clientX - scale.left - scale.width / 2) <= scale.width / 10)
          tip(midpointHint)
      }
      reset()
      if (value === undefined || returned) return
      const point = snap(value)
      if (!tap) return advance(point, false)
      confirmTap(point, e.timeStamp)
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
  }

  // A stray second tap can hit the next card. Keep undo, editing and
  // intentional swipes independent of the tap guard.
  function confirmTap(point: Point | 'skip', time: number) {
    if (repeated(point, time)) {
      tip('連點只算一次')
      return
    }
    advance(point, false)
  }

  // A sheet restores focus to its opener. Let horizontal arrows return to
  // the scale from there, without capturing text editing or modal keys.
  useLayoutEffect(() => {
    function startFromPage(e: globalThis.KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !document.querySelector('dialog[open]')
      ) {
        if (drag.current) {
          e.preventDefault()
          reset()
        } else {
          rail.current?.closest('.play')?.querySelector<HTMLButtonElement>('.pl-back')?.click()
        }
        return
      }
      if (
        (e.target !== document.body &&
          !(e.target instanceof HTMLButtonElement && e.target.closest('.play'))) ||
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.isComposing ||
        document.querySelector('dialog[open]') ||
        (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')
      )
        return
      e.preventDefault()
      choosePreview(snap((saved ?? 2) + (e.key === 'ArrowRight' ? 1 : -1)))
    }
    window.addEventListener('keydown', startFromPage)
    return () => window.removeEventListener('keydown', startFromPage)
  }, [saved])
  function choosePreview(point: Point) {
    highlight(true)
    move(point)
    rail.current?.querySelectorAll('button')[point].focus()
  }

  function key(e: KeyboardEvent, index: Point) {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape' && keyboardPreview) {
      e.preventDefault()
      highlight(false)
      move(undefined)
      rail.current?.focus({ preventScroll: true })
      return
    }
    const target = {
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      Home: 0,
      End: 4,
    }[e.key]
    if (target === undefined) return
    e.preventDefault()
    choosePreview(snap(target))
  }

  return (
    <section
      className="slide-play"
      data-value={cancel ? undefined : selected}
      data-moving={moving}
      data-cancel={cancel}
      data-low-hint={!!hintBottom}
      data-raised={!!hintBottom && hintBottom > 51}
      style={
        {
          '--lean-offset': position - 2,
          '--grip-x': cancel ? drift + 'px' : undefined,
          '--hint-bottom': hintBottom && hintBottom + 'px',
        } as CSSProperties
      }
      aria-label="滑卡作答"
    >
      <h1 {...gesture}>你覺得近期政治報導偏哪邊？</h1>
      <div
        className="slide-deck"
        data-editing={answer !== undefined}
        data-pale={!!row.wordmark && paleMarks.has(id)}
        {...gesture}
      >
        {answer !== undefined && !cancel && !moving && (
          <>
            {correction && <span className="slide-correction">{correction}</span>}
            <button className="pl-clear" onPointerDown={(e) => e.stopPropagation()} onClick={clear}>
              {removesFromCard ? '清除並移出圖卡' : '清除此答'}
            </button>
          </>
        )}
        {cancel && (
          <span className="slide-stamp" aria-hidden>
            放開取消
          </span>
        )}
        {moving && selected !== undefined && (
          <span className="slide-stamp" aria-hidden>
            {labels[selected]}
            {keyboardPreview && ' · Enter 確認'}
          </span>
        )}
        <div className="slide-card">
          <span className="slide-scope" role="status">
            {outletScope[id]}
            {!separateTip && hint && (outletScope[id] ? ' · ' + hint : hint)}
          </span>
          {row.wordmark ? (
            <img
              draggable={false}
              className="slide-wordmark"
              src={row.wordmark}
              alt=""
              onLoad={({ currentTarget: mark }) => {
                // Very small official rasters blur when stretched across a phone.
                mark.style.maxWidth = (mark.naturalWidth <= 160 ? 160 : mark.naturalWidth * 1.5) + 'px'
              }}
            />
          ) : (
            <Logo media={current} size={96} />
          )}
          <strong aria-live="polite" className={row.wordmark ? 'pl-sr' : ''}>
            {name}
          </strong>
          <span className="slide-midpoint" role="status">
            {separateTip && hint}
          </span>
          <span ref={grip} className="slide-grip" aria-hidden>
            <MoveHorizontal />
          </span>
        </div>
      </div>
      <div
        className="slide-scale"
        ref={rail}
        role="radiogroup"
        aria-label={name + ' 藍綠五段量尺'}
        tabIndex={-1}
        aria-description="方向鍵預選，Enter 確認，Tab 移至選項"
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === ' ' || e.key === 'Enter') e.preventDefault()
          else key(e, saved ?? 2)
        }}
        onBlur={(e) => {
          if (!drag.current && !e.currentTarget.contains(e.relatedTarget)) {
            highlight(false)
            move(undefined)
          }
        }}
        {...gesture}
      >
        {levels.map((index) => (
          <button
            key={index}
            role="radio"
            aria-label={index === 2 ? '立場多元，呈現不同立場' : labels[index]}
            title={labels[index]}
            aria-checked={saved === index}
            aria-description={
              keyboardPreview && moving && selected === index ? '預選，按 Enter 確認' : undefined
            }
            tabIndex={(selected ?? 2) === index ? 0 : -1}
            data-active={selected === index}
            onKeyDown={(e) => key(e, index)}
            onClick={(e) => {
              if (e.detail === 0) advance(index, true)
              else if ((window.visualViewport?.scale ?? 1) > 1.01) confirmTap(index, e.timeStamp)
            }}
          >
            <span>
              {selected === index && !(keyboardPreview && moving) && (
                <Check size={17} strokeWidth={3.5} aria-hidden />
              )}
            </span>
            <b aria-hidden>{index === 2 ? '立場多元' : labels[index]}</b>
          </button>
        ))}
      </div>
      <div className="slide-actions">
        {picker}
        <button
          className="slide-news pl-link"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            articleStart.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={(e) => {
            const start = articleStart.current
            if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 20)
              articleStart.current = undefined
          }}
          onPointerCancel={() => {
            articleStart.current = undefined
          }}
          onClick={(e) => {
            if (e.detail === 0 || articleStart.current) news(id)
          }}
        >
          <Newspaper size={16} aria-hidden /> 看報導
        </button>
        {!editingSkip && (
          <button
            className={answer === undefined ? 'pl-link slide-skip' : 'pl-link'}
            aria-label={removesFromCard ? '略過並移出圖卡' : undefined}
            onKeyDown={(e) => {
              if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
            }}
            onClick={(e) => confirmTap('skip', e.timeStamp)}
          >
            {answer === 'skip' ? (
              '繼續'
            ) : saved === undefined ? (
              '不熟略過'
            ) : (
              <span>{removesFromCard ? '略過並移出' : '改為略過'}</span>
            )}
            {answer === 'skip' && <SkipForward size={15} />}
          </button>
        )}
      </div>
    </section>
  )
}
