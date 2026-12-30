import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Check, MoveHorizontal, Newspaper, Pointer, SkipForward, X } from 'lucide-react'
import { ReportMark } from './Reference'
import { bundle, Logo } from './Logo'
import { paleMarks } from './scalePoster'
import { labels, outletScope, type Point, type ScaleProps } from './scale'
import './SlideCard.css'

const clamp = (n: number) => Math.max(0, Math.min(4, n))
const snap = (n: number) => (2 + Math.sign(n - 2) * Math.round(Math.abs(clamp(n) - 2))) as Point
const minSwipe = 40
// A thumb arcs across the large card. Keep the narrower rail stricter.
const cardSlope = 0.85
const middleHint = '中間請點「多方並陳」'
const gripHint = '左右滑越遠越偏，中間請按下方「多方並陳」'
const levels = [0, 1, 2, 3, 4] as const

export default function SlideCard(props: ScaleProps) {
  const lastTap = useRef<{ id: string; point: Point | 'skip'; burst: number } | undefined>(undefined)
  const stage = useRef<HTMLDivElement>(null)
  const [firstKeyAnswer, markFirstKeyAnswer] = useState<string>()
  const explainedMiddle = useRef(false)
  const [zoomed, setZoomed] = useState(false)
  useLayoutEffect(() => {
    // Stop a horizontal fling from swallowing the next tap in mobile Chrome.
    // Keep vertical scroll, multi-touch zoom and panning a magnified page native.
    const root = stage.current!
    let start: Touch | undefined
    let slope = 1.2
    function touchStart(e: TouchEvent) {
      // On a full-screen card keep enough of a thumb arc to show cancellation
      // just beyond the answer threshold. Never trap a scrollable page.
      const onTrack = (e.target as Element).closest('.slide-scale, .slide-grip')
      slope = onTrack ? 1.2 : document.documentElement.scrollHeight > window.innerHeight ? cardSlope : 0.7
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
        Math.max(7, Math.abs(finger.clientY - start.clientY) * slope)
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
        explainMiddle={() => {
          if (explainedMiddle.current) return false
          explainedMiddle.current = true
          return true
        }}
        showKeys={!!firstKeyAnswer && props.current.id !== firstKeyAnswer}
        {...props}
        reportMark={
          props.side !== undefined ? (
            <Newspaper size={16} aria-hidden />
          ) : (
            <ReportMark item={props.current} period={props.period} />
          )
        }
        repeated={(point, time) => {
          // Keep rapid bursts on one outlet without delaying a regular second answer.
          const last = lastTap.current
          const id = props.current.id
          // Even taps on different keys can belong to one burst while a new card enters.
          if (last && last.id !== id) {
            const interval = last.point === point ? 235 : 200
            if (time - last.burst < interval) {
              // A reader can deliberately skip several unfamiliar outlets in succession.
              if (point !== 'skip' && time - last.burst <= 155) last.burst = time
              return true
            }
          }
          lastTap.current = { id, point, burst: time }
          return false
        }}
        advance={(value, keyboard) => {
          if (keyboard && firstKeyAnswer === undefined) markFirstKeyAnswer(props.current.id)
          else if (firstKeyAnswer) markFirstKeyAnswer('')
          if (keyboard || lastTap.current?.id !== props.current.id) lastTap.current = undefined
          props.rate(props.current.id, value)
          props.next(props.current.id, value)
        }}
      />
    </div>
  )
}

function Card({
  side,
  draftHint,
  reportMark,
  showKeys,
  explainMiddle,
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
  reportMark: ReactNode
  showKeys: boolean
  explainMiddle: () => boolean
  repeated: (point: Point | 'skip', time: number) => boolean
  advance: (value: Point | 'skip', keyboard: boolean) => void
}) {
  const { id, name } = current
  const searchRail = side && import.meta.env.MODE === 'production-play'
  const row = bundle.rows.find((r) => r.id === id)!
  const [broken, markBroken] = useState(false)
  const wordmark = !broken && row.wordmark
  const answer = ratings[id]
  const saved = typeof answer === 'number' ? answer : undefined
  const [hint, showHint] = useState('')
  const tipTimer = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (showKeys && !outletScope[id]) tip('1 到 5 預選，按 Enter 確認')
    return () => window.clearTimeout(tipTimer.current)
  }, [showKeys, id])
  function tip(message: string) {
    showHint(message)
    window.clearTimeout(tipTimer.current)
    tipTimer.current = window.setTimeout(() => showHint(''), 1600)
  }
  const [drift, setDrift] = useState<number>()
  const [fromCentre, setFromCentre] = useState(false)
  const [hintBottom, setHintBottom] = useState<number>()
  const [preview, move] = useState<number>()
  const [keyboardPreview, highlight] = useState(false)
  const cancel = drift !== undefined && preview === undefined
  // Browsers may cancel the pointer stream for a vertical pan. Observe the
  // touch without intercepting scrolling, pinch zoom, or recording a vote.
  const verticalStart = useRef<{ x: number; y: number; scroll: number } | undefined>(undefined)
  function offAxisHint(dx: number, dy: number) {
    const x = Math.abs(dx)
    const y = Math.abs(dy)
    if (y < 32 || x >= y * cardSlope) return
    if (y <= x * 2) tip('再橫一點，或直接點選')
    else if (answer === undefined && y >= 55 && explainMiddle()) tip(middleHint)
  }
  const articleStart = useRef<{ x: number; y: number } | undefined>(undefined)
  const drag = useRef<{
    pointer: number
    x: number
    y: number
    rail: boolean
    origin: Point
    dragged: boolean
    middle: boolean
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
    const near = Math.max(minSwipe, width / 10)
    const startedInCentre = Math.abs(start.x - centre) <= width / 10
    // Swiping the card uses distance. On the scale the finger points to
    // a colour, regardless of where on the handle the gesture started.
    // A pixel-rounded start on the centre tick must agree with a card swipe.
    const offset = Math.abs(start.x - centre) <= 1 ? dx : e.clientX - centre
    // Map the card's cancellation threshold to the visual halfway mark.
    // Direct drags on the rail still follow the exact pointer position.
    const distance = Math.abs(dx)
    const origin = start.origin
    if (showMotion && (distance > 8 || drift !== undefined))
      setDrift(start.rail ? offset : ((origin - 2) * width) / 5 + (dx / near) * (width / 10))
    if (start.rail) {
      const point = clamp(2 + (offset / width) * 5)
      if (dy > Math.max(12, Math.abs(dx))) return
      // A tap on a dot can choose it. A tap in the gaps is exploratory.
      if (
        e.currentTarget !== rail.current &&
        !start.dragged &&
        Math.abs(offset - ((snap(point) - 2) * width) / 5) > 22
      )
        return
      // Dragging the saved thumb back to its original colour cancels.
      // The colour buttons still accept an explicit tap on the same answer.
      if (e.currentTarget !== rail.current && snap(point) === saved) return
      const thumbOffset = (((saved ?? 2) - 2) * width) / 5
      const startedOnThumb =
        e.currentTarget !== rail.current && Math.abs(start.x - centre - thumbOffset) <= width / 10
      if (snap(point) === 2 && !(startedOnThumb && saved !== undefined)) {
        // A deliberate slide from a coloured key or dot to the centre
        // selects the middle. Returning to a blank handle still cancels.
        if (!startedInCentre && distance >= minSwipe && distance >= dy * 1.2 && Math.abs(offset) <= 22)
          return 2
        const tolerance = start.middle ? 20 : 12
        if (!startedInCentre || start.dragged || Math.hypot(dx, dy) >= tolerance) return
        if (e.currentTarget !== rail.current && (saved === undefined || e.type !== 'pointerup')) return
      } else if (startedInCentre || startedOnThumb) {
        // Ignore a short nudge unless the finger reaches the adjacent
        // tick's touch target. Returning to the starting tick cancels.
        if (Math.abs(dx) < dy * 1.2) return
        const distance = Math.abs(offset - (startedOnThumb ? thumbOffset : 0))
        if (Math.abs(dx) < minSwipe && distance < width / 5 - 11) return
      }
      return point
    }
    if (distance < near || distance < dy * cardSlope) return
    // A short swipe above the saved tick moves one step. A swipe through
    // the logo starts afresh and can reach either extreme on a wide card.
    const steps = dx < 0 ? origin : 4 - origin
    const stride = steps > 2 ? (width * 0.47 - near) / (steps - 1) : Math.min(135, width * 0.3) - near
    const strength = 0.50001 + (distance - near) / Math.max(1, stride)
    // Reaffirming a saved answer on the card advances just like a tap.
    // Returning to the starting position still cancels above.
    return clamp(origin + Math.sign(dx) * strength)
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
    const scale = rail.current!.getBoundingClientRect()
    const column = Math.floor(((e.clientX - scale.left) * 5) / scale.width)
    const origin = column === saved ? saved : 2
    // A slide from a side key into the centre is a valid answer.
    setFromCentre(onRail ? saved === undefined && column === 2 : origin === 2)
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      rail: onRail,
      origin,
      dragged: false,
      middle: e.currentTarget === rail.current && column === 2,
      bottom,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (onRail) {
      if (e.currentTarget !== rail.current && column === 2 && saved === undefined) tip(gripHint)
      move(track(e))
    }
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
      if (start.rail && Math.hypot(dx, e.clientY - start.y) >= (start.middle ? 20 : 12)) start.dragged = true
      const value = track(e, true)
      if (start.middle && value !== undefined && snap(value) !== 2) start.dragged = true
      move(start.dragged && dx < 12 ? undefined : value)
    },
    onPointerUp: (e: PointerEvent) => {
      if (drag.current?.pointer !== e.pointerId) return
      if ((window.visualViewport?.scale ?? 1) > 1.01) return reset()
      const value = track(e)
      const dx = Math.abs(e.clientX - drag.current.x)
      const dy = Math.abs(e.clientY - drag.current.y)
      const tap =
        drag.current.rail && dx < (drag.current.middle && value !== undefined && snap(value) === 2 ? 20 : 12)
      const returned = tap && drag.current.dragged
      if (!drag.current.rail && value === undefined && e.pointerType !== 'touch') offAxisHint(dx, dy)
      if (value === undefined && !returned && dy < 16 && dx >= 20 && saved === undefined) {
        tip('再滑遠一點，或直接點選')
      } else if (value === undefined && !returned && drift === undefined && Math.hypot(dx, dy) < 8) {
        if (!drag.current.rail) tip(saved === undefined ? gripHint : '左右滑調整，拉回取消')
        else if (e.currentTarget !== rail.current) tip(gripHint)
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
          e.target !== rail.current &&
          !(
            e.target instanceof HTMLElement &&
            e.target.closest('.play') &&
            e.target.matches('button, .pl-rail a, .pl-rail summary')
          )) ||
        window.getSelection()?.isCollapsed === false ||
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.isComposing ||
        document.querySelector('dialog[open]') ||
        (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && !/^[1-5]$/.test(e.key))
      )
        return
      e.preventDefault()
      if (/^[1-5]$/.test(e.key)) {
        choosePreview(levels[Number(e.key) - 1])
      } else choosePreview(snap((saved ?? 2) + (e.key === 'ArrowRight' ? 1 : -1)))
    }
    window.addEventListener('keydown', startFromPage)
    return () => window.removeEventListener('keydown', startFromPage)
  }, [saved])
  function choosePreview(point: Point) {
    showHint('')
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
      data-middle-hint={!moving && !cancel && (hint === gripHint || hint === middleHint)}
      data-blank-track={
        !keyboardPreview && selected !== 2 && (saved === undefined || (drift !== undefined && fromCentre))
      }
      data-low-hint={!!hintBottom}
      data-raised={!!hintBottom && hintBottom > 51}
      style={
        {
          '--lean-offset': position - 2,
          '--landing': snap(position) - 2,
          '--grip-x': cancel ? drift + 'px' : undefined,
          '--hint-bottom': hintBottom && hintBottom + 'px',
        } as CSSProperties
      }
      aria-label="滑卡作答"
    >
      <h1 {...gesture}>
        <span>這家媒體的政治報導</span>偏哪邊？
      </h1>
      <div
        className="slide-deck"
        data-editing={answer !== undefined}
        data-pale={!!wordmark && paleMarks.has(id)}
        onTouchStart={(e) => {
          const finger = e.touches[0]
          verticalStart.current =
            e.touches.length === 1 && (window.visualViewport?.scale ?? 1) <= 1.01
              ? { x: finger.clientX, y: finger.clientY, scroll: window.scrollY }
              : undefined
        }}
        onTouchEnd={(e) => {
          const start = verticalStart.current
          verticalStart.current = undefined
          if (
            start &&
            !e.touches.length &&
            e.changedTouches.length === 1 &&
            window.scrollY === start.scroll &&
            (window.visualViewport?.scale ?? 1) <= 1.01
          ) {
            const end = e.changedTouches[0]
            offAxisHint(end.clientX - start.x, end.clientY - start.y)
          }
        }}
        {...gesture}
      >
        {answer !== undefined && !cancel && !moving && (
          <>
            {(correction || answer === 'skip') && (
              <span className="slide-correction">{correction || '已略過'}</span>
            )}
            {clear && (
              <button className="pl-clear" onPointerDown={(e) => e.stopPropagation()} onClick={clear}>
                {removesFromCard ? '清除並移出圖卡' : answer === 'skip' ? '取消略過' : '清除此答'}
              </button>
            )}
          </>
        )}
        {cancel && (
          <span className="slide-stamp" aria-hidden>
            放開取消
          </span>
        )}
        {moving && selected !== undefined && (
          <span className="slide-stamp" data-keys={keyboardPreview} aria-hidden>
            {selected === saved && !keyboardPreview && '維持'}
            {labels[selected]}
            {keyboardPreview && ' · Enter 確認'}
          </span>
        )}
        <div className="slide-card">
          <span className="slide-scope" role="status">
            {hint || outletScope[id] || (answer === undefined && draftHint)}
          </span>
          {wordmark ? (
            <img
              draggable={false}
              className="slide-wordmark"
              src={wordmark}
              onError={() => markBroken(true)}
              alt=""
              onLoad={({ currentTarget: mark }) => {
                // Very small official rasters blur when stretched across a phone.
                mark.style.maxWidth = (mark.naturalWidth <= 160 ? 160 : mark.naturalWidth * 1.5) + 'px'
              }}
            />
          ) : (
            <Logo media={current} size={96} />
          )}
          <strong aria-live="polite" className={wordmark ? 'pl-sr' : ''}>
            {name}
          </strong>
          <span ref={grip} className="slide-grip" aria-hidden>
            {fromCentre && saved === undefined && moving && !keyboardPreview && selected !== 2 && (
              <X className="slide-return" size={22} strokeWidth={2.5} />
            )}
            <span className="slide-thumb">
              {cancel && <X size={22} strokeWidth={2.5} />}
              {import.meta.env.MODE === 'production-play' && selected === undefined && !cancel && !moving ? (
                <MoveHorizontal className="slide-drag" size={26} />
              ) : (
                <Logo media={current} size={32} />
              )}
            </span>
          </span>
        </div>
      </div>
      <div
        className="slide-scale"
        ref={rail}
        role="radiogroup"
        aria-label={name + ' 藍綠五段量尺'}
        tabIndex={-1}
        aria-keyshortcuts="1 2 3 4 5"
        aria-description="方向鍵或數字 1 到 5 預選，Enter 確認，Tab 移至選項"
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            if (!e.repeat) tip('1 到 5 預選，按 Enter 確認')
          } else key(e, saved ?? 2)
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
            aria-label={index === 2 ? labels[2] + '，呈現不同立場' : labels[index]}
            title={index === 2 ? '多方並陳 · 呈現不同立場' : labels[index]}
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
              {index === 2 && selected !== 2 && (import.meta.env.MODE !== 'production-play' || !!hint) && (
                <Pointer className="slide-tap" strokeWidth={2.3} aria-hidden />
              )}
              {selected === index && !(keyboardPreview && moving) && (
                <Check size={17} strokeWidth={3.5} aria-hidden />
              )}
            </span>
            <b aria-hidden>{labels[index]}</b>
          </button>
        ))}
      </div>
      <div className="slide-actions">
        {picker}
        <button
          className="slide-news pl-link"
          aria-pressed={searchRail ? undefined : side}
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
          {reportMark} {searchRail ? '搜尋報導' : '看報導'}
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
