import { useLayoutEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  Link2,
  ListChecks,
  Maximize,
  Moon,
  Share2,
  Sun,
  X,
} from 'lucide-react'
import { api, type Session } from '../api'
import { bundle, matchesMedia, media } from './Logo'
import { labels, type Ratings } from './scale'
import {
  answerUrl,
  invitation,
  posterAuthor,
  loadMarks,
  parseScaleCard,
  scalePoster,
  scaleText,
  type PosterTheme,
  type PosterFormat,
} from './scalePoster'
import { spectrum, percentText, trafficBands } from './posterTraffic'
import './ScaleShare.css'
import { useSheetBack } from './useSheetBack'

function volume(n: number) {
  return n > 0 && n < 0.1 ? '<0.1' : n.toLocaleString('zh-TW', { maximumFractionDigits: 1 })
}

function Compare({ ratings, period }: { ratings: Ratings; period: string }) {
  const [pasted, paste] = useState('')
  const other = parseScaleCard(pasted, period, media)
  const compared = other
    ?.flatMap((row) => {
      const mine = ratings[row.id]
      return typeof mine === 'number' ? [{ ...row, mine, distance: Math.abs(mine - row.point) }] : []
    })
    .sort((a, b) => b.distance - a.distance)
  return (
    <>
      <label htmlFor="sp-pasted">和朋友比對</label>
      <textarea
        id="sp-pasted"
        aria-label="朋友的量尺文字卡"
        maxLength={8000}
        rows={4}
        value={pasted}
        placeholder="貼上朋友當天的文字卡，僅在本機比對"
        onChange={(e) => paste(e.target.value)}
      />
      {pasted && !other && <p role="status">請貼上同一天的完整 Lean 文字卡。</p>}
      {compared &&
        (compared.length ? (
          <>
            <p>共同作答 {compared.length} 家，差異由大到小。</p>
            <div className="sp-pair">
              <b>媒體</b>
              <b>我</b>
              <b>朋友</b>
            </div>
            {compared.map((row) => (
              <div key={row.id} className="sp-pair">
                <strong>{row.name}</strong>
                <span>{labels[row.mine]}</span>
                <span>{labels[row.point]}</span>
              </div>
            ))}
          </>
        ) : (
          <p>還沒有兩人都填過的媒體。</p>
        ))}
    </>
  )
}

type Props = {
  previousPool?: ReadonlySet<string>
  cleared?: ReadonlySet<string>
  remaining?: number
  ratings: Ratings
  period: string
  selection: string[] | undefined
  format: PosterFormat
  setFormat: (format: PosterFormat) => void
  theme: PosterTheme
  setTheme: (theme: PosterTheme) => void
  full: ReadonlySet<string>
  setFull: (ids: Set<string>) => void
  logos: boolean
  setLogos: (value: boolean) => void
  previous: string[]
  retain: (ids: string[], previous: string[], action?: 'restore' | string[]) => void
  close: () => void
}

function canShareImages() {
  if (!navigator.share || !navigator.canShare) return false
  try {
    return navigator.canShare({ files: [new File([], 'Lean.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

function showSection(event: SyntheticEvent<HTMLDetailsElement>) {
  const section = event.currentTarget
  if (event.target === section && section.open) section.scrollIntoView({ block: 'nearest' })
}

export default function ScaleShare({
  previousPool,
  cleared,
  remaining,
  ratings,
  period,
  selection,
  retain,
  previous,
  close,
  full,
  setFull,
  logos,
  setLogos,
  format,
  setFormat,
  theme,
  setTheme,
}: Props) {
  // The signature belongs only to this preview. Closing it restores anonymity.
  const [signature, setSignature] = useState<string | null>(null)
  const [accountStatus, setAccountStatus] = useState('')
  const accountRequest = useRef(0)
  const author = posterAuthor(signature ?? '')
  const picker = useRef<HTMLDetailsElement>(null)
  const pickList = useRef<HTMLDivElement>(null)
  const pickSearch = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const offsets = useRef<{ all?: number; selected?: number }>({})
  const friends = useRef<HTMLDetailsElement>(null)
  const [enlarged, enlarge] = useState(false)
  const [zoom, setZoom] = useState(false)
  const detail = useRef<HTMLCanvasElement>(null)
  const zoomButton = useRef<HTMLButtonElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const [selecting, setSelecting] = useState(false)
  function collapseSelection() {
    const section = picker.current
    if (!section) return
    section.open = false
    section.querySelector('summary')?.focus({ preventScroll: true })
  }
  // As with Back, Escape closes one layer. A search with text handles
  // Escape first, and the enlarged canvas has its own native dialog.
  useLayoutEffect(() => {
    if (enlarged) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (picker.current?.open) {
        event.preventDefault()
        collapseSelection()
      } else if (friends.current?.open) {
        event.preventDefault()
        friends.current.open = false
        friends.current.querySelector('summary')?.focus()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [enlarged])
  useSheetBack(selecting, collapseSelection)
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
    if (onPicture) pointAt(event)
    else
      zoomAt.current = {
        x: 0.5,
        y: firstRow.current.y,
        bands: true,
      }
    setZoom(onPicture && !picker.current?.open)
    enlarge(true)
  }
  const [copyStatus, reportCopy] = useState('')
  const [manualLink, showLink] = useState(false)
  const [nativeShare, setNativeShare] = useState(canShareImages)
  const [preview, setPreview] = useState<{ text: string; author: string; version: string }>()
  const [error, fail] = useState(false)
  const [status, report] = useState('')
  const nameInput = useRef<HTMLInputElement>(null)
  const signButton = useRef<HTMLButtonElement>(null)
  function editSignature(value: string | null) {
    accountRequest.current++
    setAccountStatus('')
    setSignature(value)
    report('')
  }
  async function fillDisplayName() {
    const request = ++accountRequest.current
    setAccountStatus('讀取中…')
    try {
      const { user } = await api<Session>('/api/me')
      if (request !== accountRequest.current) return
      if (!user?.name) return setAccountStatus('尚未登入，可直接輸入暱稱。')
      if (user.name.length > 20) return setAccountStatus('請改用 20 字以內的暱稱。')
      editSignature(user.name)
    } catch {
      if (request === accountRequest.current) setAccountStatus('無法讀取帳號，可直接輸入暱稱。')
    }
  }
  const answered = media.flatMap(({ id, name }) => {
    const point = ratings[id]
    return typeof point === 'number' ? [{ id, name, point }] : []
  })
  const recoverable = previous.filter((id) => typeof ratings[id] === 'number')
  // The quiz can start with a non-portal brand. The artwork retains the
  // original ranked order, with unranked outlets in their directory order.
  const rows = answered.filter((r) => !selection || selection.includes(r.id))
  const rank = (id: string) => {
    const index = bundle.ranked.indexOf(id)
    return index < 0 ? bundle.ranked.length : index
  }
  rows.sort((a, b) => rank(a.id) - rank(b.id))
  useLayoutEffect(() => {
    if (!rows.length && picker.current) picker.current.open = true
  }, [rows.length])
  const chosen = rows.map((r) => r.id)
  // Keep new and re-entered answers separate. Both require an explicit
  // opt-in even when another group has just been added to the artwork.
  const [suggestions, setSuggestions] = useState(() => {
    if (!previousPool) return []
    const pending = answered.filter((m) => !chosen.includes(m.id))
    return [
      { label: '重填', items: pending.filter((m) => cleared?.has(m.id)) },
      { label: '新填', items: pending.filter((m) => !previousPool.has(m.id)) },
    ].filter((group) => group.items.length)
  })
  const searchable = answered.length >= 10
  const matches = query.trim() ? new Set(media.filter((m) => matchesMedia(m, query)).map((m) => m.id)) : null
  const choices = (selectedOnly ? rows : answered).filter((m) => !matches || matches.has(m.id))
  const view = selectedOnly ? 'selected' : 'all'
  useLayoutEffect(() => {
    offsets.current = {}
    pickList.current?.scrollTo(0, 0)
  }, [query])
  useLayoutEffect(() => {
    const offset = offsets.current[view]
    if (offset !== undefined) pickList.current?.scrollTo(0, offset)
  }, [view])
  const fixedAll = selection && rows.length === answered.length
  const allFull = rows.every(({ id }) => full.has(id))
  const allCompact = rows.every(({ id }) => !full.has(id))
  const switchMark = (id: string) => {
    const next = new Set(full)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setFull(next)
    report('')
  }
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = scaleText(rows, period)
  const version = JSON.stringify([text, logos, theme, format, chosen.map((id) => full.has(id)), author])
  const renderId = useRef(0)
  const visible = preview?.text === text && preview.author === author && !error
  const ready = visible && preview.version === version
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
    copy.style.setProperty('--aspect', String(original.width / original.height))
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
    area.style.setProperty('--detail-aspect', String(copy.width / (copy.height * 2 * (bottom - top))))
    area.scrollLeft = copy.clientWidth * x - area.clientWidth / 2
    area.scrollTop = Math.max(
      copy.clientHeight * top,
      Math.min(copy.clientHeight * bottom - area.clientHeight, copy.clientHeight * y - area.clientHeight / 2),
    )
  }, [zoom])
  const stats = spectrum(rows, bundle.traffic)
  const description = trafficBands
    .map(
      (name, i) =>
        name +
        '，網站 ' +
        percentText(stats.web.shares[i].percent) +
        '，YouTube ' +
        percentText(stats.yt.shares[i].percent),
    )
    .join('。')
  const imageLabel = [
    author || '匿名',
    '我眼中的媒體',
    ...rows.map((row) => row.name + ' ' + labels[row.point]),
    description,
    'Lean，換你標註，lean.comeout.tw',
  ].join('。')
  const fileName = 'Lean-我眼中的台灣媒體.png'
  useLayoutEffect(() => {
    renderId.current++
    const target = canvas.current
    if (!target) setPreview(undefined)
    fail(false)
    if (!target || !rows.length) return
    let active = true
    const draw = async () => {
      const icons = logos ? await loadMarks(rows, bundle.rows, full) : new Map()
      if (!active || target !== canvas.current) return
      firstRow.current = scalePoster(target, stats, icons, logos ? full : new Set(chosen), {
        theme,
        format,
        author,
      })
      setPreview({ text, author, version })
    }
    void draw().catch(() => {
      if (active) {
        fail(true)
        if (friends.current) friends.current.open = true
      }
    })
    return () => {
      active = false
    }
  }, [ratings, period, selection, logos, theme, full, format, author])
  function choose(ids: string[], action?: 'restore' | string[]) {
    if (!Array.isArray(action)) setSuggestions([])
    // Restore can only undo the most recent selection clear. An older,
    // broader selection must never reappear when the last answer is removed.
    if (!ids.length) setSelectedOnly(false)
    retain(ids, ids.length ? [] : chosen, action)
    reportCopy('')
    report('')
  }
  async function copy() {
    report('')
    showLink(false)
    try {
      await navigator.clipboard.writeText(text)
      reportCopy('已複製文字卡。')
    } catch {
      reportCopy('請長按文字卡，選取全部後複製。')
    }
  }
  async function copyInvitation() {
    reportCopy('')
    try {
      await navigator.clipboard.writeText(answerUrl)
      showLink(false)
      report('已複製作答連結，不含答案或署名。')
    } catch {
      showLink(true)
      report('請長按下方連結複製，不含答案或署名。')
    }
  }
  function download() {
    try {
      const a = document.createElement('a')
      a.href = canvas.current!.toDataURL('image/png')
      if (!a.href.startsWith('data:image/png')) throw Error()
      a.download = fileName
      a.click()
      report('已要求下載 PNG，請查看裝置的下載項目。')
    } catch {
      report('無法下載圖片，請改用文字卡。')
    }
  }
  function offerDownload() {
    setNativeShare(false)
    report('這裡無法直接分享圖片，請下載圖片或複製邀請連結。')
  }
  function share() {
    report('')
    reportCopy('')
    const current = canvas.current
    if (!current?.toBlob || !navigator.share) return offerDownload()
    const snapshot = renderId.current
    current.toBlob(async (blob) => {
      if (!current.isConnected || canvas.current !== current || renderId.current !== snapshot) return
      if (!blob) return report('無法匯出圖片，請改用文字卡。')
      try {
        const files = [new File([blob], fileName, { type: 'image/png' })]
        if (!navigator.canShare?.({ files })) return offerDownload()
        const post = { files, title: '我眼中的媒體', text: invitation, url: answerUrl }
        const withText = { files, text: invitation + ' ' + answerUrl }
        const payload = navigator.canShare(post) ? post : navigator.canShare(withText) ? withText : { files }
        await navigator.share(payload)
        if (!('text' in payload) && renderId.current === snapshot) {
          report('僅分享圖片，可另按「複製邀請連結」。')
        }
      } catch (e) {
        if (!(e instanceof Error && e.name === 'AbortError')) offerDownload()
      }
    })
  }
  return (
    <section className="sp-sheet">
      {Boolean(remaining) && (
        <button className="pl-link sp-return sp-resume" onClick={close}>
          <ArrowLeft size={16} aria-hidden /> 補答略過的 {remaining} 家
        </button>
      )}
      {rows.length === 0 && answered.length > 0 && (
        <div className="sp-empty">
          <ListChecks size={28} aria-hidden />
          <span>尚未選取媒體</span>
        </div>
      )}
      {rows.length > 0 && (
        <div className="sp-frame">
          {error && <p>這台裝置無法繪製圖片，請改用文字卡。</p>}
          <div className="sp-preview" data-format={format} hidden={error} aria-busy={!ready}>
            {!visible && !error && (
              <small className="sp-loading" role="status">
                正在製作圖卡…
              </small>
            )}
            <canvas
              key={text}
              className="pl-canvas"
              onClick={inspect}
              style={{ visibility: visible ? 'visible' : 'hidden' }}
              role="img"
              aria-label={imageLabel}
              ref={canvas}
            />
          </div>
        </div>
      )}
      {enlarged && (
        <dialog
          className="sp-enlarged"
          aria-label="放大圖卡"
          onCancel={(e) => e.stopPropagation()}
          onClose={() => {
            setZoom(false)
            enlarge(false)
            zoomButton.current?.focus({ preventScroll: true })
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close()
          }}
        >
          <div className="pl-row pl-head">
            <b>{zoom ? (author ? '署名' : '匿名') + ' · 可拖移' : '完整圖卡'}</b>
            <button className="pl-link sp-scale" onClick={() => setZoom(!zoom)}>
              {zoom ? '完整圖卡' : '放大 2×'}
            </button>
            <button aria-label="關閉放大圖卡" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>
              <X size={22} />
            </button>
          </div>
          <div
            className="sp-pan"
            data-zoom={zoom}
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
                pointAt(event)
                setZoom(!zoom)
              }}
              role="img"
              aria-label={imageLabel}
            />
          </div>
        </dialog>
      )}
      {answered.length > 0 && (
        <div className="sp-controls">
          <details
            className="sp-selection"
            ref={picker}
            onToggle={(e) => {
              const box = e.currentTarget
              setSelecting(box.open)
              if (!box.open) setQuery('')
              if (!box.open && nameInput.current === document.activeElement) {
                nameInput.current?.scrollIntoView({ block: 'center' })
              } else box.closest('dialog')?.scrollTo(0, 0)
            }}
          >
            <summary aria-description={fixedAll ? '選媒體，新增作答須手動加入圖卡' : undefined}>
              <ListChecks size={18} aria-hidden />
              {fixedAll ? '已固定' : '選媒體'} {rows.length}/{answered.length}
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className="pl-row sp-pick-actions">
              {matches ? (
                <button
                  className="pl-link"
                  disabled={!choices.length}
                  onClick={() => choose(choices.map((m) => m.id))}
                >
                  只選符合的 {choices.length} 家
                </button>
              ) : (
                <>
                  <button
                    className="pl-link"
                    disabled={chosen.length === choices.length}
                    onClick={() => choose(choices.map((m) => m.id))}
                  >
                    全選
                  </button>
                  {choices.length > 3 && (
                    <button className="pl-link" onClick={() => choose(choices.slice(0, 3).map((m) => m.id))}>
                      只選前 3 家
                    </button>
                  )}
                  {!rows.length && recoverable.length ? (
                    <button className="pl-link" onClick={() => choose(recoverable, 'restore')}>
                      還原選取
                    </button>
                  ) : (
                    <button className="pl-link" disabled={!rows.length} onClick={() => choose([])}>
                      全部取消
                    </button>
                  )}
                </>
              )}
            </div>
            {searchable && (
              <div className="sp-pick-search">
                <input
                  ref={pickSearch}
                  type="search"
                  aria-label="搜尋已答媒體"
                  placeholder="搜尋名稱或簡稱"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      setQuery('')
                    }
                  }}
                />
                <button
                  className="pl-btn"
                  aria-pressed={selectedOnly}
                  disabled={!chosen.length}
                  onClick={() => {
                    offsets.current[view] = pickList.current?.scrollTop ?? 0
                    setSelectedOnly(!selectedOnly)
                  }}
                >
                  <span className="sp-check">{selectedOnly && <Check size={14} />}</span>
                  只看已選
                </button>
              </div>
            )}
            <div className="sp-select" ref={pickList}>
              {!choices.length && (
                <p role="status">{selectedOnly ? '找不到符合的已選媒體' : '找不到符合的媒體'}</p>
              )}
              {choices.map(({ id, name, point }) => (
                <button
                  key={id}
                  className="pl-pick"
                  aria-pressed={chosen.includes(id)}
                  onClick={(e) => {
                    // A keyboard user's focused item disappears when deselected in this view.
                    const button = e.currentTarget
                    if (selectedOnly && button.matches(':focus-visible')) {
                      const next = button.nextElementSibling ?? button.previousElementSibling
                      const target = next instanceof HTMLButtonElement ? next : pickSearch.current
                      target?.focus({ preventScroll: true })
                    }
                    choose(chosen.includes(id) ? chosen.filter((i) => i !== id) : [...chosen, id])
                  }}
                >
                  <span className="sp-check">{chosen.includes(id) && <Check size={14} />}</span>
                  <span className="sp-outlet">
                    {name}
                    <small>{labels[point]}</small>
                  </span>
                </button>
              ))}
            </div>
            <button className="pl-btn pl-main sp-done" disabled={!rows.length} onClick={collapseSelection}>
              {rows.length ? '完成選取' : '至少選 1 家'}
            </button>
          </details>
          {rows.length > 0 && !error && (
            <button
              className="pl-icon sp-zoom"
              aria-label="查看完整圖卡"
              disabled={!ready}
              ref={zoomButton}
              onClick={inspect}
            >
              <Maximize size={20} />
            </button>
          )}
          <div className="pl-themes sp-identity" role="group" aria-label="圖卡署名">
            <button aria-pressed={signature === null} onClick={() => editSignature(null)}>
              匿名
            </button>
            <button
              ref={signButton}
              aria-pressed={signature !== null}
              onClick={() => {
                if (picker.current) picker.current.open = false
                editSignature(signature ?? '')
                nameInput.current?.focus()
              }}
            >
              署名
            </button>
          </div>
          {signature !== null && (
            <div className="sp-author">
              <input
                type="text"
                ref={nameInput}
                autoFocus
                aria-label="帳號或暱稱"
                placeholder="帳號或暱稱，留空匿名"
                aria-describedby="sp-signature-privacy"
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                value={signature}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  signButton.current?.focus({ preventScroll: true })
                }}
                onChange={(e) => editSignature(e.target.value)}
              />
              <small id="sp-signature-privacy">離開預覽就會清除署名</small>
              {location.origin === new URL(answerUrl).origin && (
                <button className="pl-link" onClick={fillDisplayName}>
                  帶入帳號顯示名稱
                </button>
              )}
              {accountStatus && <small role="status">{accountStatus}</small>}
            </div>
          )}
        </div>
      )}
      {rows.length > 0 && suggestions.length > 0 && (
        <div className="sp-suggestions">
          {suggestions.map(({ label, items }) => {
            const ids = items.map((m) => m.id)
            const included = ids.every((id) => chosen.includes(id))
            const name = items.length === 1 ? items[0].name : ' ' + items.length + ' 家'
            const action = (included ? '已加入' : '加入') + label + '的'
            const description = action + name
            return (
              <button
                key={label}
                className="pl-link sp-recent"
                aria-pressed={included}
                aria-label={description}
                title={description}
                onClick={() =>
                  choose(included ? chosen.filter((id) => !ids.includes(id)) : [...chosen, ...ids], ids)
                }
              >
                <span className="sp-check">{included && <Check size={14} />}</span>
                <span>
                  <span>{action}</span>
                  {name}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {rows.length ? (
        <>
          {!error && (
            <div className="pl-row pl-buttons">
              <button
                className={nativeShare ? 'pl-btn' : 'pl-btn pl-main'}
                disabled={!ready}
                onClick={download}
              >
                <Download size={17} aria-hidden />
                下載圖片
              </button>
              {nativeShare ? (
                <button className="pl-btn pl-main" disabled={!ready} onClick={share}>
                  <Share2 size={17} aria-hidden />
                  分享圖片
                </button>
              ) : null}
              <button className="pl-btn" onClick={copyInvitation}>
                <Link2 size={17} aria-hidden />
                <span>
                  {status.startsWith('已複製作答') ? '已複製連結' : '複製邀請連結'}
                  <small className="sp-private">不含答案</small>
                </span>
              </button>
            </div>
          )}
          <div className="sp-status" role="status">
            {status}
          </div>
          {manualLink && (
            <input readOnly aria-label="邀請連結" value={answerUrl} onFocus={(e) => e.target.select()} />
          )}
          <details onToggle={showSection} className="pl-detail sp-settings">
            <summary>
              圖卡設定{' '}
              <small>
                {format === 'free' ? '自由高度' : format} · {theme === 'light' ? '亮色' : '暗色'}
              </small>
            </summary>
            <div className="pl-themes sp-formats" role="group" aria-label="圖卡比例">
              {(['4:5', '9:16', 'free'] as const).map((value) => (
                <button
                  key={value}
                  aria-pressed={format === value}
                  onClick={() => {
                    setFormat(value)
                    report('')
                  }}
                >
                  {value === 'free' ? '自由高度' : value === '4:5' ? '4:5 貼文' : '9:16 限動'}
                </button>
              ))}
            </div>
            <div className="pl-row sp-mode">
              <div className="pl-themes" role="group" aria-label="圖卡背景">
                {(['light', 'dark'] as const).map((value) => (
                  <button
                    key={value}
                    aria-pressed={theme === value}
                    onClick={() => {
                      setTheme(value)
                      report('')
                    }}
                  >
                    {value === 'light' ? <Sun size={17} /> : <Moon size={17} />}
                    {value === 'light' ? '亮色' : '暗色'}
                  </button>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={logos}
                  onChange={(e) => {
                    setLogos(e.target.checked)
                    report('')
                  }}
                />
                Logo
              </label>
            </div>
            {logos && (
              <div className="pl-row sp-variants">
                <span>全部 Logo</span>
                <div className="pl-themes" role="group" aria-label="全名 Logo">
                  <button
                    aria-pressed={allFull}
                    onClick={() => {
                      setFull(new Set(media.map((m) => m.id)))
                      report('')
                    }}
                  >
                    全名
                  </button>
                  <button
                    aria-pressed={allCompact}
                    onClick={() => {
                      setFull(new Set())
                      report('')
                    }}
                  >
                    圖示
                  </button>
                </div>
              </div>
            )}
            {logos && (
              <details onToggle={showSection} className="pl-detail sp-logos">
                <summary>逐家調整 Logo</summary>
                <div className="sp-select">
                  {rows.map(({ id, name }) => (
                    <div key={id} className="sp-choice">
                      <span>{name}</span>
                      <button
                        className="pl-link"
                        aria-label={(full.has(id) ? '全名' : '圖示') + '，切換' + name + ' Logo'}
                        aria-pressed={full.has(id)}
                        onClick={() => switchMark(id)}
                      >
                        {full.has(id) ? '全名' : '圖示'}
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
            <details onToggle={showSection} className="pl-detail sp-data">
              <summary>流量占比與來源</summary>
              <p>左右各按五段流量占比繪製。每欄以已選且有資料的總量為分母，缺值不計。</p>
              <p>
                左欄 ·{' '}
                <a href="https://site.observe.tw/api/" target="_blank" rel="noreferrer">
                  網站雷達
                </a>{' '}
                {stats.webPeriod ?? '暫缺'}，{stats.web.count}{' '}
                家台灣月造訪估值，可能含非新聞頁。母子網域同選只計母網域。
              </p>
              <p>
                右欄 ·{' '}
                <a href="https://youtube.observe.tw/api/" target="_blank" rel="noreferrer">
                  有影儀表板
                </a>{' '}
                {stats.ytPeriod ?? '暫缺'}，{stats.yt.count} 家全球觀看淨增（{stats.channels} / {stats.mapped}{' '}
                個頻道）。取相鄰月底累計差，含舊片，受刪片影響。同家頻道合計為負時標「淨減」，不計入占比。
              </p>
              <p>兩欄地區與單位不同，無法推算支持率。圖示權利歸各媒體。</p>
              <p>{description}</p>
              <div className="sp-volume">
                <b>媒體</b>
                <b>造訪（萬）</b>
                <b>觀看（萬）</b>
              </div>
              {stats.values.map((v) => (
                <div className="sp-volume" key={v.id}>
                  <span>{v.name}</span>
                  <span>{v.web === null ? (v.overlaps ? '已合併' : '—') : volume(v.web * 100)}</span>
                  <span>{v.yt === null ? (v.declined ? '淨減' : '—') : volume(v.yt / 10000)}</span>
                </div>
              ))}
            </details>
          </details>
        </>
      ) : (
        <p>{answered.length ? '請先選要分享的媒體。' : '填一家就能做圖卡。'}</p>
      )}
      <details
        onToggle={showSection}
        className="pl-detail sp-friends"
        ref={friends}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.nativeEvent.isComposing || !(e.target instanceof HTMLTextAreaElement))
            return
          e.preventDefault()
          e.currentTarget.querySelector('summary')?.focus()
        }}
      >
        <summary>文字卡與朋友比對</summary>
        {rows.length > 0 && (
          <>
            <label htmlFor="sp-copy">我的文字卡 · 不含署名</label>
            <textarea
              id="sp-copy"
              aria-label="你的量尺文字卡"
              readOnly
              rows={Math.min(rows.length + 6, 12)}
              value={text}
              onFocus={(e) => e.target.select()}
            />
            <button className="pl-btn" onClick={copy}>
              <Copy size={16} />
              複製文字卡
            </button>
            <small role="status">{copyStatus}</small>
          </>
        )}
        <Compare ratings={ratings} period={period} />
      </details>
      {remaining === 0 && (
        <button className="pl-link sp-return" onClick={close}>
          <ArrowLeft size={16} aria-hidden /> 檢查答案
        </button>
      )}
    </section>
  )
}
