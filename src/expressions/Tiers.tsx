import { useRef, useState } from 'react'
import { Download, GripVertical, Undo2 } from 'lucide-react'
import { MediaMark } from '../art/MediaMark'
import { useMediaList } from './useMediaList'
import type { ActivityProps, Values } from './types.ts'
import './tiers.css'

const tiers = [
  { id: 'yes', label: '會推薦' },
  { id: 'depends', label: '視情況推薦' },
  { id: 'no', label: '不會推薦' },
  { id: '', label: '未分類' },
]
type MediaList = ActivityProps['media']
type Move = { id: string; from: string; to: string }

function tierOf(value: string) {
  return tiers.find(tier => tier.id === value) ?? tiers[tiers.length - 1]
}

export function moveTier(values: Values, { id, from, to }: Move) {
  if (from === to || tierOf(values[id]).id !== from || tierOf(to).id !== to) return values
  const next = { ...values }
  if (to) next[id] = to
  else delete next[id]
  return next
}

export function tierText(media: MediaList, values: Values, selected: ReadonlySet<string>, period: string) {
  const lines = tiers.flatMap(({ id, label }) => {
    if (!id) return []
    const names = media.filter(m => selected.has(m.id) && values[m.id] === id).map(m => m.name)
    return names.length ? [label + '｜' + names.join('、')] : []
  })
  if (!lines.length || !period.trim()) return ''
  return [
    '我的媒體推薦分層',
    '分層依據｜我有多願意向朋友推薦各家媒體的台灣政治新聞',
    '觀察期間｜' + period,
    ...lines,
    '同層不分先後。僅代表我的推薦意願，與媒體政治立場無關。',
  ].join('\n')
}

function download(text: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  link.download = 'lean-tiers.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

export function Tiers({ media, period, values, onChange }: ActivityProps) {
  const [history, setHistory] = useState<Move[]>([])
  const [selected, setSelected] = useState(new Set<string>())
  const [notice, setNotice] = useState('')
  const [over, setOver] = useState<string | null>(null)
  const dragging = useRef<string | null>(null)
  const focus = useRef<string | null>(null)
  const board = useRef<HTMLDivElement>(null)
  const last = history.at(-1)
  const { visible, controls } = useMediaList(media)
  const classified = media.filter(m => tierOf(values[m.id]).id)
  const text = tierText(media, values, selected, period)

  function move(id: string | null, to: string, undo = false) {
    const medium = media.find(m => m.id === id)
    if (!medium) return
    const change = { id: medium.id, from: tierOf(values[medium.id]).id, to }
    const next = moveTier(values, change)
    if (values === next) return
    setHistory(undo ? history.slice(0, -1) : [...history, change])
    // Reconfirm edited answers before including them in the export.
    if (selected.has(medium.id)) {
      const selection = new Set(selected)
      selection.delete(medium.id)
      setSelected(selection)
    }
    focus.current = visible.includes(medium) ? medium.id : null
    const message = (undo ? '已復原，' : '') + medium.name + ' 已移至「' + tierOf(to).label + '」。'
    setNotice(message + (selected.has(medium.id) ? '已取消勾選這家媒體。' : ''))
    onChange(next)
  }

  function finishDrag() {
    dragging.current = null
    setOver(null)
  }

  function targetAt(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tier]')
    return row && board.current?.contains(row) ? row.dataset.tier! : null
  }

  if (!media.length) return <p className="flow-panel empty-message">目前沒有可供分層的媒體資料。</p>

  return (
    <div className="tiers">
      <h2>你會向朋友推薦哪些媒體的台灣政治新聞？</h2>
      <p>依這段期間的推薦意願分層，同層不分先後。接觸不足或還沒決定的媒體可留在未分類。</p>
      <div className="tier-tools">
        <p>拖曳媒體名稱，或用旁邊的選單移動。</p>
        <button type="button" className="btn" disabled={!last || tierOf(values[last.id]).id !== last.to}
          onClick={() => last && move(last.id, last.from, true)}>
          <Undo2 size={16} aria-hidden="true" />復原上一步
        </button>
      </div>
      {controls}
      <div ref={board} className="flow-panel" onDragLeave={e => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver(null)
      }}>
        {tiers.map(tier => {
          const items = visible.filter(m => tierOf(values[m.id]).id === tier.id)
          return (
            <section key={tier.id} aria-label={tier.label} className="tier-row" data-tier={tier.id}
              data-over={over === tier.id || undefined}
              onDragOver={e => {
                if (!dragging.current) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                setOver(tier.id)
              }}
              onDrop={e => {
                e.preventDefault()
                move(dragging.current, tier.id)
                finishDrag()
              }}>
              <h3>{tier.label} <small>{items.length} 家</small></h3>
              <div className="tier-items">
                {!items.length && <small>{visible.length < media.length ? '本層沒有符合的媒體' : tier.id ? '尚無媒體' : '已全部分層'}</small>}
                {items.map(m => (
                  <div className="tier-item" key={m.id}>
                    <span draggable onDragStart={e => {
                      // Touch and pen already use pointer capture, including on long press.
                      if (dragging.current) return e.preventDefault()
                      dragging.current = m.id
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('application/x-lean-tier', 'move')
                    }} onDragEnd={finishDrag}
                    onPointerDown={e => {
                      if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return
                      e.currentTarget.setPointerCapture(e.pointerId)
                      dragging.current = m.id
                    }}
                    onPointerMove={e => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                      if (e.clientY < 90) window.scrollBy(0, -12)
                      else if (e.clientY > window.innerHeight - 48) window.scrollBy(0, 12)
                      setOver(targetAt(e.clientX, e.clientY))
                    }}
                    onPointerUp={e => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                      const target = targetAt(e.clientX, e.clientY)
                      if (target !== null) move(m.id, target)
                      finishDrag()
                    }}
                    onLostPointerCapture={e => { if (e.pointerType !== 'mouse') finishDrag() }}
                    onPointerCancel={e => { if (e.pointerType !== 'mouse') finishDrag() }}>
                      <GripVertical size={16} aria-hidden="true" /><MediaMark media={m} />{m.name}
                    </span>
                    <select aria-label={m.name + ' 的推薦程度'} value={tier.id} onChange={e => move(m.id, e.target.value)}
                      ref={node => {
                        if (node && focus.current === m.id) {
                          focus.current = null
                          node.focus()
                        }
                      }}>
                      {tiers.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
      <p role="status">{notice}</p>
      <div className="share-grid">
        <section className="flow-panel pick-list" aria-label="選擇要分享的媒體">
          <div className="pick-head">
            <h2>勾選要分享的媒體{visible.length < media.length && '（含搜尋範圍外）'}</h2>
            <button type="button" className="flow-link" disabled={!selected.size}
              onClick={() => setSelected(new Set())}>全部取消</button>
          </div>
          {!classified.length && <p className="empty-message">分層後即可選取，未分類不會匯出。</p>}
          {classified.map(m => (
            <label key={m.id}>
              <input type="checkbox" checked={selected.has(m.id)} onChange={e => {
                const next = new Set(selected)
                if (e.target.checked) next.add(m.id)
                else next.delete(m.id)
                setSelected(next)
              }} />
              <span>{m.name}</span><small>{tierOf(values[m.id]).label}</small>
            </label>
          ))}
        </section>
        <section className="share-preview" aria-label="分層分享預覽">
          {text ? <>
            <textarea rows={7} readOnly aria-label="分層分享文字" value={text} onFocus={e => e.target.select()} />
            <button type="button" className="btn btn-primary" onClick={() => download(text)}>
              <Download size={17} aria-hidden="true" />下載分層文字
            </button>
          </> : <p className="preview-empty">{period.trim() ? '勾選後可預覽、複製或下載文字。' : '缺少觀察期間，暫時無法匯出。'}</p>}
        </section>
      </div>
    </div>
  )
}
