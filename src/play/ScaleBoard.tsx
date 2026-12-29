import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { GripVertical, Newspaper } from 'lucide-react'
import type { Media } from '../model'
import { Logo } from './Logo'
import { labels, outletScope, type Point, type ScaleProps } from './scale'
import './ScaleBoard.css'

const points: Point[] = [0, 1, 2, 3, 4]
type Drag = { pointer: number; x: number; y: number; moving: boolean }
type RowProps = Pick<ScaleProps, 'rate' | 'news' | 'select'> & {
  outlet: Media
  answer: Point | 'skip' | undefined
  index: number
  current: boolean
}

function Row({ outlet, answer, index, current, rate, news, select }: RowProps) {
  const { name, id } = outlet
  const gesture = useRef<Drag | null>(null)
  const track = useRef<HTMLDivElement>(null)
  const [position, preview] = useState<number>()
  const value = typeof answer === 'number' ? answer : undefined
  const shown = position === undefined ? value : Math.round(position)
  const visible = position ?? value

  function pick(point: Point | 'skip') {
    rate(id, point)
    select(id)
  }

  // The first and last tick sit in the centres of their full-width tap targets.
  function coordinate(clientX: number) {
    const { left, width } = track.current!.getBoundingClientRect()
    return Math.min(4, Math.max(0, ((clientX - left) / width) * 5 - 0.5))
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    gesture.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, moving: false }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== e.pointerId) return
    if (!drag.moving) {
      const dx = Math.abs(e.clientX - drag.x)
      const dy = Math.abs(e.clientY - drag.y)
      if (Math.max(dx, dy) < 6) return
      if (dy > dx) {
        gesture.current = null
        return
      }
      drag.moving = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    preview(coordinate(e.clientX))
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current
    // Implicit touch capture transfers from a radio to the row when dragging.
    if (e.type === 'lostpointercapture' && e.target !== e.currentTarget) return
    if (!drag || drag.pointer !== e.pointerId) return
    gesture.current = null
    preview(undefined)
    if (e.type !== 'pointerup') return
    const startedOnTrack = drag.x >= track.current!.getBoundingClientRect().left
    if (!startedOnTrack && e.clientX < track.current!.getBoundingClientRect().left) return
    if (drag.moving || startedOnTrack) pick(Math.round(coordinate(e.clientX)) as Point)
  }
  return (
    <div className="sb-row" data-current={current} data-position={shown}>
      <div className="sb-info">
        <button
          type="button"
          className="sb-news"
          onClick={() => news(id)}
          aria-label={[name, outletScope[id], '看報導'].filter(Boolean).join('，')}
        >
          <b>
            {name}
            {outletScope[id] && <small>{outletScope[id]}</small>}
          </b>
          <Newspaper size={15} aria-hidden />
        </button>
        <span className="sb-label">
          {shown !== undefined ? labels[shown] : answer === 'skip' ? '已略過' : ''}
        </span>
        <button
          type="button"
          className="sb-skip"
          aria-label={'略過' + name}
          disabled={answer === 'skip'}
          onClick={() => pick('skip')}
        >
          略過
        </button>
      </div>
      <div
        className="sb-input"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <div className="sb-dock" aria-hidden>
          {visible === undefined ? (
            <>
              <GripVertical size={13} />
              <span className="sb-logo">
                <Logo media={outlet} size={28} />
              </span>
            </>
          ) : (
            <span>{String(index + 1).padStart(2, '0')}</span>
          )}
        </div>
        <div className="sb-track" role="radiogroup" aria-label={name + '的觀點傾向'} ref={track}>
          {points.map((point) => (
            <label key={point}>
              <input
                type="radio"
                name={'board-' + id}
                value={point}
                checked={value === point}
                aria-label={labels[point]}
                onChange={() => pick(point)}
              />
              <i aria-hidden />
            </label>
          ))}
          {visible !== undefined && (
            <span
              className="sb-logo"
              data-moving={position !== undefined}
              style={{ left: 10 + 20 * visible + '%' }}
            >
              <Logo media={outlet} size={28} />
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ScaleBoard({ media, current, ratings, rate, news, select, jumpId }: ScaleProps) {
  const list = useRef<HTMLDivElement>(null)
  // Reposition only on entry or an explicit jump. Moving the list between
  // pointerup and the browser click can accidentally open a report.
  useLayoutEffect(() => {
    const viewport = list.current
    const row = viewport?.querySelector<HTMLElement>('[data-current=true]')
    if (!viewport || !row) return
    const top = row.offsetTop
    if (top < viewport.scrollTop || top + row.offsetHeight > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTop = top
    }
  }, [jumpId])

  return (
    <section className="sb-board" aria-label="媒體光譜板">
      <div className="sb-axis" aria-hidden>
        {labels.map((label, i) =>
          i === 0 || i === 4 ? <b key={label}>{label}</b> : <span key={label}>{label}</span>,
        )}
      </div>
      <div
        className="sb-list"
        ref={list}
        role="group"
        aria-label="媒體作答清單"
        tabIndex={0}
        onKeyDown={(e) => {
          const box = e.currentTarget
          // Native Space scroll animates beyond the next Tab, even with
          // reduced motion. Only handle it on the list, never on a control.
          const space = e.target === box && e.key === ' '
          if (e.altKey || e.ctrlKey || e.metaKey || (e.shiftKey && !space)) return
          if (e.key === 'Tab' && e.target === box && box.scrollTop > 0) {
            // Resume where the reader paged, not at the top of the roster.
            const view = box.getBoundingClientRect()
            const first = Array.from(box.children).find((row) => {
              const bounds = row.getBoundingClientRect()
              return bounds.top >= view.top && bounds.bottom <= view.bottom
            })
            const start = first?.querySelector<HTMLElement>('.sb-news')
            if (start) {
              e.preventDefault()
              start.focus({ preventScroll: true })
            }
            return
          }
          if (!space && !['PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) return
          if (e.target !== box && (e.key === 'Home' || e.key === 'End')) return
          if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            box.scrollTop = e.key === 'Home' ? 0 : box.scrollHeight
            return
          }
          const row = box.querySelector('.sb-row')?.getBoundingClientRect().height ?? 0
          e.preventDefault()
          // A subsequent Space should scroll, never rate the previous row.
          box.focus({ preventScroll: true })
          const forward = space ? !e.shiftKey : e.key === 'PageDown'
          box.scrollTop += Math.max(box.clientHeight / 2, box.clientHeight - row) * (forward ? 1 : -1)
        }}
        onScroll={(e) => {
          const box = e.currentTarget
          const control = document.activeElement
          if (!control || !box.contains(control) || control === box) return
          const view = box.getBoundingClientRect()
          const item = control.getBoundingClientRect()
          if (item.bottom <= view.top || item.top >= view.bottom) box.focus({ preventScroll: true })
        }}
      >
        {media.map((outlet, index) => (
          <Row
            key={outlet.id}
            outlet={outlet}
            index={index}
            answer={ratings[outlet.id]}
            current={outlet.id === current.id}
            rate={rate}
            news={news}
            select={select}
          />
        ))}
      </div>
    </section>
  )
}
