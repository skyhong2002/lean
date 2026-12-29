import { useId, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Download,
  Link2,
  ListChecks,
  Moon,
  Share2,
  SlidersHorizontal,
  Sun,
  Maximize,
  UsersRound,
} from 'lucide-react'
import { api, type Session } from '../api'
import { bundle, matchesMedia, media } from './Logo'
import { scaleText } from './friendCard'
import { FriendResults, shareRows, type Drafts } from './FriendResults'
import { labels, type Ratings } from './scale'
import { roundInvite } from './roundInvite'
import {
  answerUrl,
  invitation,
  posterAuthor,
  paleMarks,
  loadMarks,
  scalePoster,
  type PosterTheme,
  type PosterFormat,
} from './scalePoster'
import { spectrum, percentText, trafficBands } from './posterTraffic'
import './ScaleShare.css'
import { SignatureStrip, usePosterViewer } from './PosterViewer'
import { useSheetBack } from './useSheetBack'

const live = import.meta.env.MODE === 'production-play'

function markSource(id: string, full: boolean) {
  const mediaRow = bundle.rows.find((row) => row.id === id)!
  return (full && mediaRow.wordmark) || mediaRow.icon
}

function volume(n: number) {
  return n > 0 && n < 0.1 ? '<0.1' : n.toLocaleString('zh-TW', { maximumFractionDigits: 1 })
}

export type PosterScope = 'round' | 'all' | 'custom'

type Props = {
  activeScope?: PosterScope
  changeScope?: (scope: PosterScope) => void
  onCross?: Drafts['onCross']
  round?: string[]
  previewOnly?: boolean
  initialCard?: string
  ranking?: Record<string, number>
  tierSkipped?: Drafts['tierSkipped']
  reply?: Drafts['reply']
  startComparing?: boolean
  previousPool?: ReadonlySet<string>
  cleared?: ReadonlySet<string>
  remaining?: number
  ratings: Ratings
  period: string
  selection: string[] | undefined
  format: PosterFormat | undefined
  setFormat: (format: PosterFormat) => void
  theme: PosterTheme
  setTheme: (theme: PosterTheme) => void
  full: ReadonlySet<string>
  setFull: (ids: Set<string>) => void
  logos: boolean
  setLogos: (value: boolean) => void
  previous: string[]
  retain: (ids: string[], previous: string[], action?: 'restore' | 'auto' | string[]) => void
  close?: () => void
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
  onCross,
  activeScope,
  changeScope,
  round,
  previewOnly,
  initialCard,
  ranking,
  tierSkipped,
  reply,
  startComparing,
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
  format: choice,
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
  // Undo one mistaken uncheck in the same open picker. A fixed list,
  // a bulk action or reopening the picker never opts in implicitly.
  const unchecked = useRef<string | undefined>(undefined)
  const pickList = useRef<HTMLDivElement>(null)
  const pickSearch = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const offsets = useRef<{ all?: number; selected?: number }>({})
  const friends = useRef<HTMLDetailsElement>(null)
  useLayoutEffect(() => {
    if (startComparing && friends.current) friends.current.open = true
  }, [startComparing])
  const copyRequest = useRef(0)
  const [comparing, setComparing] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  function collapseSelection() {
    const section = picker.current
    if (!section) return
    section.open = false
    section.querySelector('summary')?.focus({ preventScroll: true })
  }
  const [adjusting, adjust] = useState(false)
  const customizeButton = useRef<HTMLButtonElement>(null)
  function finishCustomizing() {
    setSelecting(false)
    setSelectedOnly(false)
    setQuery('')
    unchecked.current = undefined
    adjust(false)
    customizeButton.current?.focus({ preventScroll: true })
  }
  useSheetBack(adjusting, finishCustomizing)
  useSheetBack(selecting, collapseSelection)
  const [manualLink, showLink] = useState(false)
  const [nativeShare, setNativeShare] = useState(canShareImages)
  const [preview, setPreview] = useState<{ text: string; author: string; version: string }>()
  const [error, fail] = useState(false)
  const [status, report] = useState('')
  const nameInput = useRef<HTMLInputElement>(null)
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
  // A new round never silently adds previous responses to the image or invite.
  // Respect any narrower manual choice until the reader explicitly expands it.
  const [localScope, updateScope] = useState<PosterScope>('round')
  const scope = activeScope ?? localScope
  const setScope = changeScope ?? updateScope
  const signatureHint = useId()
  const scoped = useMemo(() => {
    if (!round || scope === 'custom') return selection
    if (scope === 'all') return undefined
    return round.filter((id) => !selection || selection.includes(id))
  }, [scope, round, selection])
  const { answered, rows } = shareRows(ratings, scoped)
  // Prefer a short social post for a normal round, with room for the
  // wordmarks on a long list. Any explicit choice takes precedence.
  const dense = !!round && rows.length >= 25
  const format = choice ?? (dense ? 'free' : '4:5')
  const thisRound = round && answered.filter((m) => round.includes(m.id))
  const recoverable = previous.filter((id) => typeof ratings[id] === 'number')
  useLayoutEffect(() => {
    if (!rows.length && picker.current && !friends.current?.open) picker.current.open = true
  }, [rows.length, adjusting])
  const chosen = rows.map((r) => r.id)
  const inviteUrl = live && chosen.length ? roundInvite(chosen) : answerUrl
  useLayoutEffect(() => {
    copyRequest.current++
    showLink(false)
    report('')
  }, [inviteUrl])
  const inviteLabel = live ? '複製同題連結' : '複製邀請連結'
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
  const outputId = useRef(0)
  const [exported, setExported] = useState(false)
  const visible = preview?.text === text && preview.author === author && !error
  const ready = visible && preview.version === version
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
    '兩側為所選媒體的網站流量與 YouTube 觀看量占比估算',
    description,
    'Lean，換你標註，lean.comeout.tw',
  ].join('。')
  const { enlarged, viewer, inspect, firstRow, zoomButton, thumbnail } = usePosterViewer({
    canvas,
    ready,
    imageLabel,
    report,
    author,
    picker,
    version,
    dense: rows.length >= 25 || labels.some((_, i) => rows.filter((row) => row.point === i).length >= 10),
  })
  // As with Back, Escape closes one layer. A search with text handles
  // Escape first, and the enlarged canvas has its own native dialog.
  useLayoutEffect(() => {
    if (enlarged) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (picker.current?.open) {
        event.preventDefault()
        collapseSelection()
      } else if (
        adjusting &&
        (!document.querySelector('dialog[open]') || customizeButton.current?.closest('dialog[open]'))
      ) {
        event.preventDefault()
        finishCustomizing()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [enlarged, adjusting])
  const fileName = 'Lean-我眼中的台灣媒體.png'
  // Even an edit that normalizes to the same printed name invalidates a
  // pending share. Track the raw signature separately from canvas drawing.
  useLayoutEffect(() => {
    outputId.current++
    setExported(false)
  }, [ratings, period, scoped, logos, theme, full, format, signature])
  useLayoutEffect(() => {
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
        if (friends.current && !picker.current?.open) friends.current.open = true
      }
    })
    return () => {
      active = false
    }
  }, [ratings, period, scoped, logos, theme, full, format, author])
  function choose(ids: string[], action?: 'restore' | 'auto' | string[]) {
    copyRequest.current++
    showLink(false)
    unchecked.current = undefined
    if (!Array.isArray(action)) setSuggestions([])
    // Restore can only undo the most recent selection clear. An older,
    // broader selection must never reappear when the last answer is removed.
    if (!ids.length) setSelectedOnly(false)
    if (round) setScope('custom')
    retain(ids, ids.length ? [] : chosen, action)
    report('')
  }
  async function copyInvitation() {
    const request = ++copyRequest.current
    try {
      await navigator.clipboard.writeText(inviteUrl)
      if (request !== copyRequest.current) return
      showLink(false)
      report(live ? '已複製同題連結。' : '已複製作答連結，不含答案或署名。')
    } catch {
      if (request !== copyRequest.current) return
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
      if (author) setExported(true)
      report('已要求下載 PNG，請查看裝置的下載項目。')
    } catch {
      report('無法下載圖片，請改用文字卡。')
    }
  }
  function offerDownload() {
    setNativeShare(false)
    report('這裡無法直接分享圖片，請下載圖片或' + inviteLabel + '。')
  }
  function share() {
    report('')
    const current = canvas.current
    if (!current?.toBlob || !navigator.share) return offerDownload()
    const snapshot = outputId.current
    const unchanged = () => current.isConnected && canvas.current === current && outputId.current === snapshot
    current.toBlob(async (blob) => {
      if (!unchanged()) return
      if (!blob) return report('無法匯出圖片，請改用文字卡。')
      try {
        const files = [new File([blob], fileName, { type: 'image/png' })]
        if (!navigator.canShare?.({ files })) return offerDownload()
        const caption = '兩側是所選媒體的網站流量與 YouTube 觀看量占比估算。' + invitation
        const post = { files, title: '我眼中的媒體', text: caption, url: inviteUrl }
        const withText = { files, text: caption + ' ' + inviteUrl }
        const payload = navigator.canShare(post) ? post : navigator.canShare(withText) ? withText : { files }
        await navigator.share(payload)
        if (!unchanged()) return
        if (author) setExported(true)
        if (!('text' in payload)) {
          report('僅分享圖片，可另按「' + inviteLabel + '」。')
        }
      } catch (e) {
        if (unchanged() && !(e instanceof Error && e.name === 'AbortError')) offerDownload()
      }
    })
  }
  const comparison = reply && ranking && tierSkipped && (
    <details
      key="compare"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return
        // Changing clipboard targets invalidates the other panel’s confirmation.
        copyRequest.current++
        setComparing(event.currentTarget.open)
        showLink(false)
        report('')
        showSection(event)
      }}
      className="pl-detail sp-friends"
      ref={friends}
    >
      <summary hidden={!answered.length}>
        <UsersRound size={18} aria-hidden />
        <span>
          {live ? (
            '比對答案'
          ) : (
            <>
              <span className="sp-send-card">傳文字卡，</span>和朋友比
            </>
          )}
        </span>
      </summary>
      <FriendResults
        mode="scale"
        initialCard={initialCard}
        active={comparing}
        onCross={onCross}
        answers={ratings}
        ratings={ranking}
        tierSkipped={tierSkipped}
        period={period}
        selection={selection}
        reply={reply}
      >
        {!rows.length && !!answered.length && (
          <button
            className="pl-btn"
            onClick={() => {
              if (friends.current) friends.current.open = false
              if (picker.current) {
                picker.current.open = true
                picker.current.querySelector('summary')?.focus()
              }
            }}
          >
            選擇要分享的媒體
          </button>
        )}
      </FriendResults>
    </details>
  )
  const actions = rows.length ? (
    <>
      {!error && (
        <div className="pl-row pl-buttons">
          {nativeShare && (
            <button className="pl-btn pl-main" aria-disabled={!ready} onClick={ready ? share : undefined}>
              <Share2 size={17} aria-hidden />
              分享圖片
            </button>
          )}
          <button
            className={nativeShare ? 'pl-btn' : 'pl-btn pl-main'}
            aria-disabled={!ready}
            onClick={ready ? download : undefined}
          >
            <Download size={17} aria-hidden />
            <span>
              <span>下載圖片</span>
              {!round && <small aria-hidden>PNG</small>}
            </span>
          </button>
          <button className="pl-btn" onClick={copyInvitation}>
            <Link2 size={17} aria-hidden />
            <span>
              {status.startsWith('已複製') ? '已複製連結' : inviteLabel}
              <small className="sp-private">
                {location.protocol === 'file:' ? '正式站 · 不含答案' : '不含答案'}
              </small>
            </span>
          </button>
        </div>
      )}
      <div className={live && status.startsWith('已複製') ? 'pl-sr' : 'sp-status'} role="status">
        {status}
      </div>
      {manualLink && (
        <input readOnly aria-label="邀請連結" value={inviteUrl} onFocus={(e) => e.target.select()} />
      )}
    </>
  ) : (
    !!answered.length && <p>請先選要分享的媒體。</p>
  )
  const controls = (
    <>
      {answered.length > 0 && (
        <div className="sp-controls">
          <details
            className="sp-selection"
            ref={picker}
            onToggle={(e) => {
              const box = e.currentTarget
              setSelecting(box.open)
              if (!box.open) {
                unchecked.current = undefined
                setQuery('')
              }
              if (!box.open && nameInput.current === document.activeElement) {
                nameInput.current?.scrollIntoView({ block: 'center' })
              } else if (round) {
                box.scrollIntoView({ block: 'nearest' })
              } else box.closest('dialog')?.scrollTo(0, 0)
            }}
          >
            <summary
              aria-description={
                round
                  ? '選擇圖卡及同題連結的媒體'
                  : selection
                    ? '選媒體，新答不會自動加入圖卡'
                    : '新增作答自動加入圖卡'
              }
            >
              <ListChecks size={18} aria-hidden />
              {round ? '名單' : selection ? '已固定' : '選媒體'} {rows.length}/{answered.length}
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
                  {round ? (
                    <button
                      className="pl-link"
                      disabled={selectedOnly}
                      onClick={() => choose(answered.map((m) => m.id))}
                    >
                      全選
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pl-link sp-auto"
                      role="switch"
                      aria-checked={!selection}
                      aria-description="開啟後，所有已填和後續的新答案都會加入圖卡"
                      disabled={selectedOnly}
                      onClick={() =>
                        choose(
                          answered.map((m) => m.id),
                          selection ? 'auto' : undefined,
                        )
                      }
                    >
                      自動全選
                    </button>
                  )}
                  {choices.length > 3 && (
                    <button className="pl-link" onClick={() => choose(choices.slice(0, 3).map((m) => m.id))}>
                      前 3 家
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
                    if (chosen.includes(id)) {
                      choose(chosen.filter((i) => i !== id))
                      if (!selection && !round) unchecked.current = id
                    } else {
                      const revert = unchecked.current === id && chosen.length + 1 === answered.length
                      choose([...chosen, id], revert ? 'auto' : undefined)
                    }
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
              {!rows.length
                ? '至少選 1 家'
                : round
                  ? '完成選取'
                  : selection
                    ? '完成選取 · 新答不加入'
                    : '完成選取 · 新答自動加入'}
            </button>
          </details>
          {!round && rows.length > 0 && !error && (
            <button
              className="pl-icon sp-zoom"
              aria-label="放大圖卡"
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
              {round && rows.length > 0 && (
                <SignatureStrip source={canvas} height={format === '4:5' ? 99 : 122} ready={ready} />
              )}
              <input
                type="text"
                ref={nameInput}
                autoFocus
                aria-label="帳號或暱稱"
                placeholder="帳號或暱稱，留空匿名"
                aria-describedby={signatureHint}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                value={signature}
                data-exported={ready && !!author && exported}
                onChange={(e) => editSignature(e.target.value)}
              />
              <small id={signatureHint}>暱稱只印在圖卡上，離開預覽即清除。</small>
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
    </>
  )
  const formats = (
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
          {value === 'free' ? (dense ? '易讀長圖' : '自由高度') : value === '4:5' ? '4:5 貼文' : '9:16 限動'}
        </button>
      ))}
    </div>
  )
  const settings = (
    <>
      {!!rows.length && (
        <details
          open={!!round || settingsOpen}
          onToggle={(e) => {
            if (round) return
            if (e.target !== e.currentTarget) return
            setSettingsOpen(e.currentTarget.open)
            if (e.currentTarget.open) showSection(e)
            else e.currentTarget.closest('dialog')?.scrollTo(0, 0)
          }}
          className="pl-detail sp-settings"
        >
          <summary hidden={!!round}>
            <SlidersHorizontal size={18} aria-hidden />
            圖卡設定{' '}
            <small>
              {format === 'free' ? '自由高度' : format} · {theme === 'light' ? '亮色' : '暗色'}
            </small>
          </summary>
          {!dense && formats}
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
              {!error && (
                <button
                  className="pl-link sp-inspect"
                  aria-label="放大核對圖卡"
                  disabled={!ready}
                  onClick={inspect}
                >
                  <Maximize size={16} /> 放大
                </button>
              )}
              <div className="sp-select">
                {rows.map(({ id, name }) => (
                  <div key={id} className="sp-choice">
                    <span>{name}</span>
                    <img
                      alt=""
                      className={full.has(id) && paleMarks.has(id) ? 'sp-pale' : undefined}
                      src={markSource(id, full.has(id))}
                    />
                    <button
                      className="pl-link"
                      aria-label={(full.has(id) ? '全名' : '圖示') + '，切換' + name + ' Logo'}
                      aria-pressed={full.has(id)}
                      onClick={() => switchMark(id)}
                    >
                      {full.has(id) ? '全名' : '圖示'} <ArrowLeftRight size={14} aria-hidden />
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
      )}
    </>
  )
  if (round && thisRound) {
    const subset = rows.length !== thisRound.length || rows.some((m) => !round.includes(m.id))
    const cumulative = rows.length === answered.length
    return (
      <>
        {dense && formats}
        <button
          className="round-poster"
          data-format={format}
          aria-label="放大圖卡"
          ref={zoomButton}
          disabled={!ready}
          onClick={inspect}
        >
          {error
            ? '無法繪製圖卡，請調整設定。'
            : !rows.length
              ? '尚未選取媒體'
              : !ready && <span>正在製作圖卡…</span>}
          <canvas ref={canvas} role="img" aria-label={imageLabel} hidden={!ready} />
          {thumbnail}
          {ready && (
            <span className="poster-zoom" data-compact={rows.length <= 15} aria-hidden>
              <Maximize size={15} /> 放大<span>查看 {rows.length} 家</span>
            </span>
          )}
        </button>
        {viewer}
        <div className="round-export">
          {thisRound.length < answered.length && (
            <div className="pl-themes round-scope" role="group" aria-label="圖卡和同題連結的媒體">
              <button
                aria-pressed={!subset}
                onClick={() => {
                  if (selection) choose(thisRound.map((m) => m.id))
                  else setScope('round')
                }}
              >
                本輪 {thisRound.length} 家
              </button>
              <button
                aria-pressed={cumulative}
                onClick={() => {
                  setScope('all')
                }}
              >
                累計 {answered.length} 家
              </button>
            </div>
          )}
          {actions}
          <button
            className="pl-link round-share"
            ref={customizeButton}
            aria-expanded={adjusting}
            onClick={() => {
              if (adjusting) return finishCustomizing()
              adjust(true)
              requestAnimationFrame(() => {
                const tools = customizeButton.current?.parentElement
                if (tools?.closest('.live-saved') && matchMedia('(max-width: 959px)').matches) {
                  const action = tools.querySelector('.pl-buttons')
                  if (action && getComputedStyle(action).position === 'sticky')
                    zoomButton.current?.scrollIntoView({ block: 'start' })
                  else action?.scrollIntoView({ block: 'start' })
                } else tools?.scrollIntoView({ block: 'nearest' })
              })
            }}
          >
            <SlidersHorizontal size={16} aria-hidden /> {adjusting ? '收起設定' : '調整圖卡'}
            {subset && !cumulative && <small>自選 {rows.length} 家</small>}
            {author && <small>已署名</small>}
          </button>
          {adjusting && (
            <section className="sp-sheet round-custom" aria-label="調整圖卡">
              {controls}
              {settings}
            </section>
          )}
        </div>
      </>
    )
  }
  return (
    <section className="sp-sheet" data-live={live || undefined}>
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
      {viewer}
      {controls}
      {actions}
      {!previewOnly && comparison}
      {settings}
      {!live && remaining === 0 && (
        <button className="pl-link sp-return" onClick={close}>
          <ArrowLeft size={16} aria-hidden /> 檢查答案
        </button>
      )}
    </section>
  )
}
