import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Check, ChevronsLeft, ChevronsRight, Newspaper } from 'lucide-react'
import { Logo } from './Logo'
import { labels, type Point, type ScaleProps } from './scale'
import './SlideCard.css'

const clamp = (n: number) => Math.max(0, Math.min(4, n))
const snap = (n: number) => Math.round(clamp(n)) as Point
const levels = [0, 1, 2, 3, 4] as const

export default function SlideCard(props: ScaleProps) {
  const focusNext = useRef(false)
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    container.current
      ?.querySelector<HTMLButtonElement>('[role=radio][tabindex="0"]')
      ?.focus({ preventScroll: true })
  })
  return (
    <div ref={container}>
      <Card
        key={props.current.id}
        {...props}
        advance={(value, keyboard) => {
          focusNext.current = keyboard
          props.rate(props.current.id, value)
          props.next(props.current.id)
        }}
      />
    </div>
  )
}

function Card({
  media,
  current,
  ratings,
  advance,
  news,
}: ScaleProps & {
  advance: (value: Point | 'skip', keyboard: boolean) => void
}) {
  const { id, name } = current
  const answer = ratings[id]
  const saved = typeof answer === 'number' ? answer : undefined
  const [preview, move] = useState<number>()
  const drag = useRef<{ pointer: number; x: number; y: number; rail: boolean } | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const selected = preview === undefined ? saved : snap(preview)
  const position = preview ?? saved ?? 2

  function track(e: PointerEvent) {
    const start = drag.current
    if (!start || start.pointer !== e.pointerId || !rail.current) return
    const dx = e.clientX - start.x
    if (!start.rail && Math.abs(dx) < Math.max(8, Math.abs(e.clientY - start.y))) return
    const { left, width } = rail.current.getBoundingClientRect()
    // The rail has five equally sized tap zones. Dragging the card by its logo
    // or either edge should move the initial selection by the same amount.
    return clamp(start.rail ? ((e.clientX - left) / width) * 5 - 0.5 : (saved ?? 2) + (dx / width) * 6)
  }

  function reset() {
    drag.current = null
    move(undefined)
  }

  function begin(e: PointerEvent<HTMLDivElement>) {
    if (drag.current || !e.isPrimary || e.button !== 0 || (e.target as Element).closest('.slide-news')) return
    const onRail = e.currentTarget === rail.current
    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, rail: onRail }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (onRail) move(track(e))
  }

  const gesture = {
    onPointerDown: begin,
    onPointerMove: (e: PointerEvent) => {
      if (drag.current?.pointer === e.pointerId) move(track(e))
    },
    onPointerUp: (e: PointerEvent) => {
      if (drag.current?.pointer !== e.pointerId) return
      const value = track(e)
      reset()
      if (value === undefined) return
      // The next card or share sheet may appear under the finger before
      // Chrome sends its compatibility click. Consume just this touchend.
      if (e.pointerType === 'touch')
        e.currentTarget.addEventListener('touchend', (event) => { if (event.cancelable) event.preventDefault() }, {
          once: true, passive: false,
        })
      advance(snap(value), false)
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
  }

  function key(e: KeyboardEvent, index: Point) {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      return
    }
    const target = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      Home: 0,
      End: 4,
    }[e.key]
    if (target === undefined) return
    e.preventDefault()
    const point = snap(target)
    move(point)
    rail.current?.querySelectorAll('button')[point].focus()
  }

  return (
    <section
      className="slide-play"
      data-value={selected}
      data-moving={preview !== undefined}
      style={{ '--lean-offset': position - 2 } as CSSProperties}
      aria-label="滑卡作答"
    >
      <div className="slide-deck" {...gesture}>
        <ChevronsLeft className="slide-left" size={23} aria-hidden />
        <ChevronsRight className="slide-right" size={23} aria-hidden />
        <div className="slide-card">
          <span className="slide-index">
            {String(media.findIndex((m) => m.id === id) + 1).padStart(2, '0')} / {media.length}
          </span>
          <Logo media={current} size={68} />
          <strong aria-live="polite">{name}</strong>
          <button className="slide-news pl-link" onClick={() => news(id)}>
            <Newspaper size={16} />
            看報導
          </button>
        </div>
      </div>
      <div className="slide-labels">
        <span>偏藍</span>
        <b role="status">
          {selected === undefined
            ? answer === 'skip'
              ? '已略過，可重新選擇'
              : '滑卡放手或點刻度，就記下答案'
            : labels[selected]}
        </b>
        <span>偏綠</span>
      </div>
      <div
        className="slide-scale"
        ref={rail}
        role="radiogroup"
        aria-label={name + ' 藍綠五段量尺'}
        onBlur={(e) => {
          if (!drag.current && !e.currentTarget.contains(e.relatedTarget)) move(undefined)
        }}
        {...gesture}
      >
        {levels.map((index) => (
          <button
            key={index}
            role="radio"
            aria-label={labels[index]}
            title={labels[index]}
            aria-checked={selected === index}
            tabIndex={(selected ?? 2) === index ? 0 : -1}
            data-active={selected === index}
            onKeyDown={(e) => key(e, index)}
            onClick={(e) => {
              if (e.detail === 0) advance(index, true)
            }}
          >
            <span>{selected === index && <Check size={17} strokeWidth={3.5} aria-hidden />}</span>
          </button>
        ))}
      </div>
      <div className="slide-actions">
        <button className="pl-link" onClick={(e) => advance('skip', e.detail === 0)}>
          {saved === undefined ? '略過' : '改為略過'}
        </button>
      </div>
    </section>
  )
}
