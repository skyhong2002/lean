import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type PointerEvent,
  type MouseEvent,
} from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Download,
  GripVertical,
  Images,
  Link2,
  Maximize,
  Moon,
  Newspaper,
  Sun,
  SlidersHorizontal,
  CircleHelp,
  LockKeyhole,
  Pencil,
  UsersRound,
  Plus,
  Search,
  Share2,
  SkipForward,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { Wordmark } from '../art/Art'
import { Logo, bundle, matchesMedia, media } from './Logo'
import { roundInvite } from './roundInvite'
import { drawTierHeading, tierLabels, tierColors, tierGroups, tierPoster, tierTheme } from './tierPoster'
import { invitation, paleMarks, posterAuthor } from './scalePoster'
import { SignatureStrip, usePosterViewer } from './PosterViewer'
import { useSheetBack } from './useSheetBack'
import { GuestDraftHint, useCardSave } from './PrivateCard'
import { pickerKey, focusPicker, type Ratings as ScaleRatings } from './scale'
import {
  CompareReturn,
  FriendClose,
  PosterReturn,
  cancelCardSwap,
  comparePrivacy,
  hasComparison,
  localComparison,
  resumeCard,
  openComparison,
  outsideSheet,
  type Drafts,
} from './FriendResults'
import TierPublic, { Friends, TierCommunity } from './TierPublic'
import { Reference, ReportMark, ReportRail, openReportSearch } from './Reference'
import './TierList.css'

type Ratings = Record<string, number>
export function useTierDraft() {
  const [selected, select] = useState<string>()
  const [skipped, skip] = useState(() => new Set<string>())
  const [friend, holdFriend] = useState<ReturnType<typeof resumeCard>>()
  const [message, announce] = useState('')
  const [history, record] = useState<Step[]>([])
  const [ratings, change] = useState<Ratings>({})
  // Returning from home must reopen the same card, even after signing in.
  const [cumulativeRound, showCumulative] = useState<string>()
  function place(id: string, level?: number, clear = false) {
    const next = { ...ratings }
    const omitted = new Set(skipped)
    if (level === undefined) {
      delete next[id]
      if (clear) omitted.delete(id)
      else omitted.add(id)
    } else {
      next[id] = level
      omitted.delete(id)
    }
    if (selected === id) select(undefined)
    if (level === ratings[id] && omitted.has(id) === skipped.has(id)) return false
    const item = media.find((m) => m.id === id)!
    announce(item.name + '，' + (clear ? '已清除評價' : level === undefined ? '已略過' : tierLabels[level]))
    record([...history, { id, previous: ratings[id], wasSkipped: skipped.has(id) }])
    change(next)
    skip(omitted)
    return true
  }
  return {
    selected,
    select,
    skipped,
    skip,
    history,
    record,
    ratings,
    change,
    cumulativeRound,
    showCumulative,
    place,
    friend,
    holdFriend,
    message,
    announce,
  }
}

type Props = {
  onCross: NonNullable<Drafts['onCross']>
  otherPoster?: ReactNode
  privacy: (dismiss: () => void) => ReactNode
  answers: ScaleRatings
  selection?: string[]
  reply: Drafts['reply']
  round?: {
    batch: Outlet[]
    include: (id: string) => void
    onCompareEntry?: () => void
    nextCount: number
    more: () => void
    scale: () => void
  }
  desktop: boolean
  draft: ReturnType<typeof useTierDraft>
  draftHint?: string
  ratings: Ratings
  period: string
  close: () => void
}
type Step = { id: string; previous?: number; wasSkipped: boolean }
type Drag = { id: string; pointer: number; x: number; y: number; moved: boolean }
type Outlet = (typeof media)[number]
type RatingScope = [cumulative: boolean, select: (cumulative: boolean) => void]

function ignoreShortcut(event: KeyboardEvent) {
  return (
    event.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
}

export function TierPreview({
  ratings,
  comparing = false,
  batch,
  inline = false,
  scope,
}: Pick<Props, 'ratings'> & {
  comparing?: boolean
  batch?: Outlet[]
  inline?: boolean
  scope?: RatingScope
}) {
  const localScope = useState(false)
  const [cumulative, showAll] = scope ?? localScope
  // The parent remaps its batch on each render. Keep the prepared poster
  // and clipboard confirmation when the underlying selection did not change.
  const ids = batch?.map((m) => m.id).join(',')
  const roundRatings = useMemo(
    () =>
      ids !== undefined
        ? Object.fromEntries(
            ids
              .split(',')
              .filter((id) => ratings[id] !== undefined)
              .map((id) => [id, ratings[id]]),
          )
        : ratings,
    [ids, ratings],
  )
  const roundCount = Object.keys(roundRatings).length
  const total = Object.keys(ratings).length
  const visible = cumulative ? ratings : roundRatings
  const groups = tierGroups(media, visible)
  const outlets = groups.flat()
  const invite =
    import.meta.env.MODE === 'production-play' && outlets.length
      ? roundInvite(
          outlets.map((m) => m.id),
          true,
        )
      : undefined
  const [theme, setTheme] = useState(tierTheme)
  const [signature, sign] = useState<string | null>(null)
  const author = posterAuthor(signature ?? '')
  const [poster, setPoster] = useState<Awaited<ReturnType<typeof tierPoster>> & { answers: Record<string, number> }>()
  const save = useCardSave('tiers', ratings)
  const [file, setFile] = useState<File>()
  const [nativeShare, offerShare] = useState(false)
  const currentFile = useRef<File>(null)
  const copyRequest = useRef(0)
  const [status, report] = useState('')
  const [manual, showManual] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const name = 'Lean-我的媒體評價.png'
  useLayoutEffect(() => {
    // Copying a text card replaces the invitation in the clipboard.
    copyRequest.current++
    showManual(false)
    if (comparing) {
      sign(null)
      showAll(false)
      report('')
    }
  }, [comparing, invite])
  useLayoutEffect(() => {
    let active = true
    setPoster(undefined)
    report('')
    if (!Object.keys(visible).length) return
    void tierPoster(bundle.rows, visible, theme)
      .then((image) => {
        if (active) setPoster({ ...image, answers: Object.fromEntries(outlets.map(({ id }) => [id, visible[id]])) })
      })
      .catch(() => {
        if (active) report('無法匯出，請再試一次。')
      })
    return () => {
      active = false
    }
  }, [visible, theme])
  useLayoutEffect(() => {
    const target = canvas.current
    setFile(undefined)
    if (!poster || !target) return
    report('')
    target.width = poster.canvas.width
    target.height = poster.canvas.height
    const context = target.getContext('2d')!
    context.drawImage(poster.canvas, 0, 0)
    if (author) drawTierHeading(context, theme, author)
    // The viewer and download are ready even when the native file encoder
    // is waiting for an idle browser. Discard any earlier signature's file.
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return
    let active = true
    target.toBlob((blob) => {
      if (!active || !blob) return
      const image = new File([blob], name, { type: 'image/png' })
      try {
        if (navigator.canShare({ files: [image] })) {
          currentFile.current = image
          setFile(image)
          offerShare(true)
        }
      } catch {
        // Some embedded viewers reject the files probe. Download still works.
        offerShare(false)
      }
    })
    return () => {
      active = false
      currentFile.current = null
    }
  }, [poster, theme, author])
  useLayoutEffect(() => {
    if (poster && !comparing) save.generated(poster.answers)
  }, [poster, comparing])
  function download() {
    try {
      const link = document.createElement('a')
      link.download = name
      link.href = canvas.current!.toDataURL('image/png')
      if (!link.href.startsWith('data:image/png')) throw Error()
      link.click()
      report('已要求下載 PNG，請查看裝置的下載項目。')
    } catch {
      report('無法下載圖片，請改用文字卡。')
    }
  }
  async function copyInvite() {
    if (!invite) return
    const request = ++copyRequest.current
    try {
      await navigator.clipboard.writeText(invite)
      if (request !== copyRequest.current) return
      showManual(false)
      report('已複製同題連結。')
    } catch {
      if (request !== copyRequest.current) return
      showManual(true)
      report('請手動複製同題連結，不含答案。')
    }
  }
  async function share() {
    if (!file) return
    try {
      const files = [file]
      const post = { files, title: '我的媒體評價', text: invitation, url: invite }
      const withText = { files, text: invitation + ' ' + invite }
      const payload =
        invite && navigator.canShare(post)
          ? post
          : invite && navigator.canShare(withText)
            ? withText
            : { files }
      await navigator.share(payload)
      if (invite && currentFile.current === file && !('text' in payload))
        report('僅分享圖片，可另按「複製同題連結」。')
    } catch (e) {
      if (currentFile.current !== file) return
      if (e && typeof e === 'object' && 'name' in e && e.name === 'AbortError') return
      currentFile.current = null
      setFile(undefined)
      offerShare(false)
      report('無法直接分享，請下載圖片。')
    }
  }
  const imageLabel = [
    author || '匿名',
    '我的媒體評價',
    ...groups.map((group, i) => tierLabels[i] + '，' + (group.map((m) => m.name).join('、') || '無')),
    'Lean，從夯到拉，換你排，lean.comeout.tw',
  ].join('。')
  const legend = poster && (
    <div
      className="tl-legend"
      aria-hidden
      style={
        {
          gridTemplateRows: poster.tracks,
          '--legend-paper': poster.paper,
          '--legend-rule': poster.rule,
        } as CSSProperties
      }
    >
      {tierLabels.map((word, i) => (
        <div key={word} style={{ gridRow: i + 2, backgroundColor: tierColors[i] }}>
          <b>{word}</b>
        </div>
      ))}
    </div>
  )
  const { viewer, inspect, zoomButton, thumbnail } = usePosterViewer({
    canvas,
    ready: !!poster,
    imageLabel,
    version: theme + imageLabel,
    author,
    report,
    legend,
    dense: outlets.length >= 25 || groups.some((group) => group.length >= 10),
    scale: groups.every((group) => group.length <= 1) ? 1.6 : 2,
    centerTier: groups.every((group) => group.length <= 1),
  })
  const controls = (
    <>
      {roundCount < total && (
        <div className="pl-themes tl-scope" role="group" aria-label="圖卡與同題連結範圍">
          <button aria-pressed={!cumulative} onClick={() => showAll(false)}>
            本輪 {roundCount} 家
          </button>
          <button aria-pressed={cumulative} onClick={() => showAll(true)}>
            累計 {total} 家
          </button>
        </div>
      )}
      {outlets.length > 0 ? (
        <div className={inline ? 'pl-row pl-buttons' : 'pl-row'}>
          {nativeShare && (
            <button className="pl-btn pl-main" disabled={!file} onClick={share}>
              <Share2 size={17} aria-hidden />
              分享圖片
            </button>
          )}
          <button className={nativeShare ? 'pl-btn' : 'pl-btn pl-main'} disabled={!poster} onClick={download}>
            <Download size={17} aria-hidden />
            下載圖片
          </button>
          {invite && (
            <button className="pl-btn tl-invite" onClick={copyInvite}>
              <Link2 size={17} aria-hidden />
              <span>
                {status.startsWith('已複製') ? '已複製連結' : '複製同題連結'}
                <small>不含答案</small>
              </span>
            </button>
          )}
          {!inline && (
            <button
              className="pl-btn tl-zoom"
              disabled={!poster}
              aria-label="放大評價圖卡"
              ref={zoomButton}
              onClick={inspect}
            >
              <Maximize size={19} />
            </button>
          )}
        </div>
      ) : (
        <small>本輪尚未評價，補評後就能製作圖卡。</small>
      )}
      <small className={status.startsWith('已複製') ? 'pl-sr' : 'sp-status'} role="status">
        {status ||
          (!inline &&
            outlets.length > 0 &&
            (poster
              ? (author ? '署名' : '匿名') + '圖卡 · 包含已評的 ' + outlets.length + ' 家'
              : '產生圖卡中…'))}
      </small>
      {poster && save.status}
      {invite && manual && (
        <input readOnly aria-label="邀請連結" value={invite} onFocus={(event) => event.target.select()} />
      )}
      {invite && (
        <details className="tl-custom">
          <summary>
            <SlidersHorizontal size={16} aria-hidden />
            <span className="tl-open-custom">調整圖卡</span>
            <span className="tl-close-custom">收起設定</span>
            {author && <small>已署名</small>}
          </summary>
          <div className="tl-options">
            <div role="group" aria-label="圖卡背景">
              <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
                <Sun size={16} aria-hidden /> 亮色
              </button>
              <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
                <Moon size={16} aria-hidden /> 暗色
              </button>
            </div>
            <div role="group" aria-label="圖卡署名">
              <button aria-pressed={signature === null} onClick={() => sign(null)}>
                匿名
              </button>
              <button aria-pressed={signature !== null} onClick={() => sign(signature ?? '')}>
                署名
              </button>
            </div>
          </div>
          {signature !== null && (
            <label>
              {inline && <SignatureStrip source={canvas} height={150} ready={!!poster} />}
              <input
                autoFocus
                aria-label="暱稱"
                placeholder="暱稱，留空匿名"
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                value={signature}
                onChange={(event) => sign(event.target.value)}
              />
              <small>暱稱只印在圖卡上，離開預覽即清除。</small>
            </label>
          )}
        </details>
      )}
    </>
  )
  if (inline)
    return (
      <>
        {outlets.length > 0 && (
          <button
            className="round-poster"
            data-long={poster && poster.canvas.height > 1.25 * poster.canvas.width}
            aria-label="放大評價圖卡"
            aria-description={imageLabel}
            ref={zoomButton}
            disabled={!poster}
            onClick={inspect}
          >
            {!poster && !status && '正在製作圖卡…'}
            <canvas ref={canvas} aria-label={imageLabel} role="img" hidden={!poster} />
            {thumbnail}
            {poster && (
              <span className="poster-zoom" data-compact={outlets.length <= 15} aria-hidden>
                <Maximize size={15} /> 放大<span>查看 {outlets.length} 家</span>
              </span>
            )}
          </button>
        )}
        {viewer}
        <div className="round-export">{controls}</div>
      </>
    )
  return (
    <>
      <section className="tl-preview">
        <canvas ref={canvas} aria-label={imageLabel} role="img" hidden={!poster} onClick={inspect} />
        {controls}
      </section>
      {viewer}
    </>
  )
}

export default function TierList({
  onCross,
  otherPoster,
  privacy,
  answers,
  ratings,
  selection,
  reply,
  period,
  close,
  draft,
  desktop,
  round,
  draftHint,
}: Props) {
  const { selected, select, skipped, skip, history, record, change, message, announce } = draft
  const [panel, open] = useState<'choose' | 'poster' | 'news' | 'privacy' | number>()
  const isOpen = panel !== undefined
  const [comparing, compare] = useState(false)
  const [seenPoster, sawPoster] = useState(false)
  const [canContinue, offerContinue] = useState(false)
  const [query, search] = useState('')
  const [all, expand] = useState(false)
  // Keep a deliberate cumulative selection through a correction, but never
  // carry it over to a different set of outlets in the next round.
  const { cumulativeRound, showCumulative } = draft
  const [preview, setPreview] = useState<number>()
  const [moving, move] = useState<{ id: string; x: number; y: number; over?: number }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const returnTo = useRef<HTMLElement | 'current' | null>(null)
  const board = useRef<HTMLDivElement>(null)
  const summary = useRef<HTMLHeadingElement>(null)
  const edits = useRef<HTMLDetailsElement>(null)
  const reviewing = useRef(false)
  const focusOutlet = useRef<string | undefined>(undefined)
  const drag = useRef<Drag>(null)
  const afterDrag = useRef(-Infinity)
  // Guard a second tap on controls that disappear after the first click.
  const lastTap = useRef<{ time: number; x: number; y: number; row?: HTMLButtonElement } | undefined>(
    undefined,
  )
  function guardTap(event: MouseEvent) {
    if (event.type === 'pointerdown' && preview !== undefined) setPreview(undefined)
    if (event.type === 'click' && !event.detail) return
    const tap = lastTap.current
    // The row's own rate guard must see the whole burst. Keep blocking
    // new controls (an outlet or its count) exposed under the pointer.
    if (!isOpen && tap) {
      if (event.target instanceof Node && tap.row?.contains(event.target)) return
      if (
        event.timeStamp - tap.time < 320 &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 24
      ) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      lastTap.current = undefined
    }
    // Completing a round or editing a result changes the height of the board.
    const changesLayout =
      event.target instanceof Element &&
      event.target.closest(
        '.tl-clear, .tl-keep, .tl-last-skip, [data-complete=true] :is(.tl-tools button, .tl-members button, .tl-undo, .round-next)',
      )
    if (event.type === 'click' && (isOpen || changesLayout))
      lastTap.current = { time: event.timeStamp, x: event.clientX, y: event.clientY }
  }
  const last = useRef<number | null>(null)
  const allGroups = tierGroups(media, ratings)
  const count = allGroups.flat().length
  const batch = round?.batch ?? media
  const batchIds = new Set(batch.map((m) => m.id))
  const roundKey = [...batchIds].join(',')
  const waiting = batch.filter((m) => ratings[m.id] === undefined && !skipped.has(m.id))
  const omitted = batch.filter((m) => skipped.has(m.id))
  const rated = batch.length - omitted.length - waiting.length
  const cumulative = count > rated && cumulativeRound === roundKey
  const scope: RatingScope = [cumulative, (all) => showCumulative(all ? roundKey : undefined)]
  const groups =
    !round || cumulative
      ? allGroups
      : allGroups.map((group) => group.filter((m) => batchIds.has(m.id) || m.id === selected))
  const current = media.find((m) => m.id === selected) ?? waiting[0]
  const paired = !!round && desktop && !!current
  const upcoming = waiting.filter((m) => m !== current).slice(0, 4)
  const earlier = !!current && !batchIds.has(current.id)
  const recap = !!round && !current && count > 0
  const progress = cumulative
    ? '已評 ' + count + ' 家'
    : '已評 ' + rated + ' 家' + (omitted.length ? '，略過 ' + omitted.length + ' 家' : '')
  const lastCard = !waiting.length || (waiting.length === 1 && waiting[0] === current)
  const row = bundle.rows.find((m) => m.id === current?.id)
  const [broken, markBroken] = useState<string>()
  const wordmark = row && row.id !== broken && row.wordmark
  const editing = current && ratings[current.id] !== undefined
  const latest = history.at(-1)
  const previous = latest && (cumulative || batchIds.has(latest.id)) ? latest : undefined
  const previousName = previous && media.find((m) => m.id === previous.id)!.name
  const canKeepCard = localComparison || otherPoster === undefined
  const canFold = (sheet: HTMLDialogElement) => canKeepCard && openComparison(sheet)
  const dismiss = (advance = false, continuing = false) => {
    if (panel === 'poster') {
      const field = dialog.current?.querySelector<HTMLTextAreaElement>('#tp-pasted[aria-invalid=false]')
      draft.holdFriend(continuing && field ? resumeCard(field.value, period, true) : undefined)
      offerContinue(false)
    }
    if (advance) returnTo.current = 'current'
    search('')
    expand(false)
    compare(false)
    open(undefined)
  }
  useSheetBack(isOpen, dismiss)
  function showFriends() {
    sawPoster(false)
    compare(true)
    open('poster')
  }
  // Open after the game mounts so Back dismisses the comparison first.
  const onCompareEntry = round?.onCompareEntry
  useLayoutEffect(() => {
    if (onCompareEntry) {
      onCompareEntry()
      showFriends()
    }
  }, [onCompareEntry])
  useLayoutEffect(() => {
    if (panel === undefined) {
      // Restore before paint so the next Tab or arrow cannot lose its target.
      const opener = returnTo.current
      if (opener) {
        const target =
          opener !== 'current' && opener !== document.body && opener.isConnected
            ? opener
            : document.querySelector<HTMLElement>('.tl-current, .tl-recap h1, .tl-pick')
        target?.focus({ preventScroll: true })
        returnTo.current = null
      }
      return
    }
    const el = dialog.current!
    returnTo.current = document.activeElement as HTMLElement
    el.showModal()
    focusPicker(el)
    return () => el.close()
  }, [panel])

  useLayoutEffect(() => {
    // The review controls can be below the fold. Return to the card when an edit starts.
    if (reviewing.current !== recap && !isOpen) {
      window.scrollTo(0, 0)
      if (current && !focusOutlet.current) board.current?.focus({ preventScroll: true })
    }
    reviewing.current = recap
    if (!current && !isOpen && !focusOutlet.current) summary.current?.focus({ preventScroll: true })
  }, [current, recap])

  // Wait for React to enable the levels or move the logo to its new row.
  useLayoutEffect(() => {
    const id = focusOutlet.current
    if (!id) return
    focusOutlet.current = undefined
    // A fresh keyboard pick starts on the group so Enter cannot rate it by accident.
    if (selected === id && ratings[id] === undefined) return board.current?.focus({ preventScroll: true })
    const target = selected === id ? `[data-level="${ratings[id]}"] .tl-target` : `[data-outlet="${id}"]`
    const button = board.current?.querySelector<HTMLButtonElement>(target)
    if (button && edits.current) edits.current.open = true
    if (button) button.focus()
    else summary.current?.focus()
  }, [selected, ratings, panel])

  function focusLevel(level: number, preselect: boolean) {
    const button = board.current?.querySelectorAll<HTMLButtonElement>('.tl-target')[level]
    if (!button) return
    // Moving focus clears the previous button's preview on blur.
    button.focus()
    if (preselect) setPreview(level)
  }
  function levelKey(event: React.KeyboardEvent, level?: number) {
    if (event.defaultPrevented || !current) return
    if (event.key === 'Enter' || event.key === ' ') {
      if (level === undefined || ignoreShortcut(event.nativeEvent)) event.preventDefault()
      return
    }
    if (ignoreShortcut(event.nativeEvent)) return
    const next = {
      ArrowUp: level === undefined ? groups.length - 1 : level - 1,
      ArrowDown: level === undefined ? 0 : level + 1,
      Home: 0,
      End: groups.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    focusLevel(next, level === undefined || preview !== undefined)
  }
  useLayoutEffect(() => {
    function tierKey(event: KeyboardEvent) {
      const enterBoard =
        event.target === document.body && (event.key === 'ArrowUp' || event.key === 'ArrowDown')
      if (
        (!enterBoard && event.key !== 'Escape' && !/^[1-5]$/.test(event.key)) ||
        event.repeat ||
        ignoreShortcut(event) ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        drag.current ||
        (event.target !== document.body &&
          event.target !== board.current &&
          event.target !== summary.current &&
          !(event.target instanceof HTMLButtonElement && event.target.closest('.tl-play')))
      )
        return
      if (event.key !== 'Escape') {
        if (!current || window.getSelection()?.isCollapsed === false) return
        event.preventDefault()
        focusLevel(
          enterBoard ? (event.key === 'ArrowDown' ? 0 : groups.length - 1) : Number(event.key) - 1,
          true,
        )
        return
      }
      event.preventDefault()
      if (preview !== undefined) return board.current?.focus({ preventScroll: true })
      if (!editing) return close()
      focusOutlet.current = selected
      select(undefined)
    }
    window.addEventListener('keydown', tierKey)
    return () => window.removeEventListener('keydown', tierKey)
  }, [current, preview, editing, selected, select, close])

  function choose(item: Outlet, keyboard = false) {
    last.current = null
    setRepeated(false)
    if (keyboard) focusOutlet.current = item.id
    // Correcting an earlier rating must not add it to this round's invite.
    if (ratings[item.id] === undefined && !batchIds.has(item.id)) round?.include(item.id)
    select(item.id)
    if (isOpen) dismiss(true)
    announce('已選擇' + item.name)
  }

  function place(id: string, level?: number, clear = false) {
    if (!draft.place(id, level, clear)) return
    if (level !== undefined)
      requestAnimationFrame(() => {
        if (edits.current && !edits.current.open) return
        const target = board.current?.querySelector<HTMLElement>('[data-outlet="' + id + '"]')
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      })
  }

  const [repeated, showRepeated] = useState(false)
  const repeatTimer = useRef<number | undefined>(undefined)
  useLayoutEffect(() => () => window.clearTimeout(repeatTimer.current), [])
  function setRepeated(visible: boolean) {
    window.clearTimeout(repeatTimer.current)
    showRepeated(visible)
    if (visible) repeatTimer.current = window.setTimeout(() => showRepeated(false), 1300)
  }
  function rate(level: number | undefined, time: number, pointer: boolean) {
    if (!current) return
    if (pointer && last.current !== null && time - last.current < 200) {
      last.current = time
      setRepeated(true)
      return
    }
    setRepeated(false)
    last.current = pointer ? time : null
    if (!pointer && editing) focusOutlet.current = current.id
    place(current.id, level)
  }

  function undo() {
    if (!previous) return
    setRepeated(false)
    last.current = null
    const { id, previous: old, wasSkipped } = previous
    const next = { ...ratings }
    const omitted = new Set(skipped)
    if (wasSkipped) omitted.add(id)
    else omitted.delete(id)
    if (old === undefined) delete next[id]
    else next[id] = old
    change(next)
    skip(omitted)
    select(id)
    record(history.slice(0, -1))
    announce(previousName + '，已撤銷')
  }

  function target(e: PointerEvent) {
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-level]')
    return row && board.current?.contains(row) ? Number(row.dataset.level) : undefined
  }
  function gesture(item: Outlet, isCard = false) {
    function end(e: PointerEvent<HTMLButtonElement>) {
      const start = drag.current
      if (!start || start.pointer !== e.pointerId || start.id !== item.id) return
      drag.current = null
      move(undefined)
      if (e.type !== 'pointerup' || !start.moved) return
      afterDrag.current = e.timeStamp
      const level = target(e)
      if (level !== undefined) place(item.id, level)
    }
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!e.isPrimary || e.button !== 0) return
        drag.current = { id: item.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const start = drag.current
        if (!start || start.pointer !== e.pointerId || start.id !== item.id) return
        if (!start.moved && Math.hypot(start.x - e.clientX, start.y - e.clientY) < 7) return
        start.moved = true
        move({ id: item.id, x: e.clientX, y: e.clientY, over: target(e) })
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onClick(e: React.MouseEvent) {
        if (e.detail && e.timeStamp - afterDrag.current < 270) return
        if (isCard) open('choose')
        else if (selected === item.id) select(undefined)
        else choose(item, !e.detail)
      },
    }
  }

  const options = (
    typeof panel === 'number'
      ? groups[panel]
      : round && !all
        ? [...waiting, ...omitted, ...batch.filter((m) => ratings[m.id] !== undefined)]
        : [
            ...media.filter((m) => ratings[m.id] === undefined && !skipped.has(m.id)),
            ...media.filter((m) => skipped.has(m.id)),
            ...allGroups.flat(),
          ]
  ).filter((m) => matchesMedia(m, query))
  const friendLabel = draft.friend ? '繼續比對' : '和朋友比'
  const sheetTitle = comparing
    ? round
      ? '比對答案'
      : '比對文字卡'
    : typeof panel === 'number'
      ? tierLabels[panel] + ' · ' + groups[panel].length + ' 家'
      : panel === 'news' && current
        ? current.name + ' · 報導'
        : panel === 'choose'
          ? '挑媒體'
          : panel === 'privacy'
            ? round
              ? '從夯到拉與隱私說明'
              : '從夯到拉與匿名說明'
            : '我的媒體評價'
  function guardRepeat(e: React.KeyboardEvent) {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
  }
  const undoButton = previous && (
    <button className="pl-link tl-undo" onClick={undo} aria-label={'撤銷，' + previousName}>
      {!recap && skipped.has(previous.id) && (
        <span className="tl-skipped" title={previousName}>
          已略過 {previousName}
        </span>
      )}
      <Undo2 size={17} aria-hidden />
      撤銷
    </button>
  )
  const nextButton = round && round.nextCount > 0 && (
    <button className="pl-btn round-next" onClick={round.more}>
      再玩 {round.nextCount} 家
    </button>
  )
  const ranking = (
    <section className="tl-rank" aria-label="我的媒體評價">
      <div
        className="tl-board"
        ref={board}
        tabIndex={-1}
        role="group"
        aria-label={current ? '為' + current.name + '選擇等級' : '全部評價'}
        aria-description={current ? '數字 1 到 5 或上下鍵預選，Enter 或空白鍵確認' : undefined}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget) levelKey(event)
        }}
      >
        {groups.map((group, level) => (
          <div
            key={level}
            className="tl-row"
            data-level={level}
            data-over={moving?.over === level}
            style={{ '--tier': tierColors[level] } as CSSProperties}
          >
            <button
              className="tl-target"
              disabled={!current}
              data-preview={preview === level}
              aria-keyshortcuts={String(level + 1)}
              aria-description={preview === level ? '預選，按 Enter 或空白鍵確認，Esc 取消' : undefined}
              onBlur={() => setPreview(undefined)}
              onKeyDown={(event) => levelKey(event, level)}
              aria-label={
                (current ? '把' + current.name + '排到' : '') +
                tierLabels[level] +
                '，目前 ' +
                group.length +
                ' 家'
              }
              onClick={(e) => {
                if (preview !== undefined) {
                  setPreview(undefined)
                  // A second Enter must not rate the next outlet. Edits restore the logo instead.
                  if (!e.detail && !editing) board.current?.focus({ preventScroll: true })
                }
                // The empty right edge may become an edit or list button after this tap.
                if (e.detail) {
                  const label = e.currentTarget.querySelector('.tl-label')!
                  if (lastCard || e.clientX >= label.getBoundingClientRect().right)
                    lastTap.current = { time: e.timeStamp, x: e.clientX, y: e.clientY, row: e.currentTarget }
                }
                rate(level, e.timeStamp, !!e.detail)
              }}
            >
              <span className="tl-label">
                <b>{tierLabels[level]}</b>
                {current && (
                  <span className="tl-add" aria-hidden>
                    {preview === level ? (
                      level + 1
                    ) : ratings[current.id] === level ? (
                      <Check size={21} />
                    ) : (
                      <Plus size={21} />
                    )}
                  </span>
                )}
              </span>
            </button>
            {group.length > (current ? 0 : 1) && (
              <button
                className="tl-count"
                onClick={() => open(level)}
                aria-label={group.length + ' 家，查看「' + tierLabels[level] + '」名單'}
                aria-haspopup="dialog"
              >
                {group.length} 家
              </button>
            )}
            {!!group.length && (
              <div
                className="tl-members"
                aria-label={tierLabels[level] + '，' + group.length + ' 家'}
                role="group"
              >
                {group.map((m) => (
                  <button
                    key={m.id}
                    data-outlet={m.id}
                    aria-label={'修改' + m.name + '，目前' + tierLabels[level]}
                    title={m.name}
                    aria-pressed={current?.id === m.id}
                    {...gesture(m)}
                  >
                    <Logo media={m} size={38} />
                    {!current && group.length === 1 && (
                      <>
                        <span>{m.name}</span>
                        <Pencil size={16} aria-hidden />
                      </>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
  const tools = (
    <div className="tl-tools">
      {editing ? (
        <button className="pl-link tl-keep" onClick={() => select(undefined)}>
          <ArrowLeft size={16} />
          保留原評
        </button>
      ) : (
        <button className="pl-link tl-pick" onClick={() => open('choose')}>
          <Search size={17} />
          {round ? '找媒體' : '挑媒體'}
        </button>
      )}
      {current && (
        <>
          <button className="pl-link tl-news" onClick={paired ? openReportSearch : () => open('news')}>
            {paired ? <Newspaper size={16} aria-hidden /> : <ReportMark item={current} period={period} />}
            {paired ? '搜尋報導' : '看報導'}
          </button>
          {editing ? (
            <button className="pl-link tl-clear" onClick={() => place(current.id, undefined, true)}>
              <Trash2 size={16} />
              清除此評
            </button>
          ) : (
            <button
              className={lastCard ? 'pl-link tl-last-skip' : 'pl-link'}
              onClick={(e) => rate(undefined, e.timeStamp, !!e.detail)}
            >
              <SkipForward size={16} />
              不熟略過
            </button>
          )}
        </>
      )}
      {!current && omitted.length > 0 && (
        <button className="pl-link" onClick={() => choose(omitted[0])}>
          {cumulative ? '補評本輪' : round ? '補評' : '補排略過的'} {omitted.length} 家
        </button>
      )}
      {recap && undoButton}
      {!current && !recap && nextButton}
    </div>
  )
  const active = moving && media.find((m) => m.id === moving.id)
  const help = (
    <button
      className={round ? 'pl-link tl-help' : 'pl-icon'}
      aria-label={round ? '隱私與說明，資料來源與草稿管理' : '匿名與說明，隱私、資料來源與草稿管理'}
      onClick={() => open('privacy')}
    >
      {round ? <CircleHelp size={18} aria-hidden /> : <LockKeyhole size={16} aria-hidden />}
      <span>
        <span>{round ? '隱私與' : '匿名與'}</span>說明
      </span>
    </button>
  )
  return (
    <main
      className="tl-play"
      data-live={!!round || undefined}
      data-paired={paired}
      onPointerDownCapture={guardTap}
      onClickCapture={guardTap}
    >
      <header className={round ? 'tl-bar round-nav' : 'tl-bar'}>
        <div className="tl-return">
          <button
            className={round ? 'pl-link dh-back' : 'pl-link'}
            onClick={close}
            aria-keyshortcuts="Escape"
            aria-label={round ? '回首頁看統計' : '回到立場作答'}
          >
            <ArrowLeft size={16} aria-hidden />
            {round ? <Wordmark /> : '立場'}
          </button>
          {round ? (
            <button className="pl-link" onClick={round.scale} title="切換到媒體立場">
              <ArrowLeftRight size={17} aria-hidden />
              媒體立場
            </button>
          ) : (
            help
          )}
        </div>
        {!round && <h1>從夯到拉</h1>}
        {localComparison ? (
          <button
            type="button"
            className={round ? 'pl-link pl-compare tp-button' : 'tp-button'}
            aria-label={friendLabel}
            data-resume={!!draft.friend}
            aria-haspopup="dialog"
            onClick={showFriends}
          >
            <UsersRound size={18} aria-hidden />
            <span>{friendLabel}</span>
          </button>
        ) : (
          <TierPublic
            tierSkipped={skipped}
            answers={answers}
            ratings={ratings}
            period={period}
            selection={selection}
            reply={reply}
          />
        )}
        {round && help}
      </header>
      {recap ? (
        <section className="round-end tl-recap" data-complete="true" onKeyDown={guardRepeat}>
          <div className="round-title" aria-live="polite">
            <h1 ref={summary} tabIndex={-1}>
              {cumulative ? '累計評價' : '本輪完成'}
            </h1>
            <span>
              {progress}
              {(cumulative || !omitted.length) && <GuestDraftHint />}
            </span>
          </div>
          <TierPreview ratings={ratings} batch={batch} inline comparing={comparing} scope={scope} />
          <div className="round-tools tl-submit">
            <TierCommunity ratings={ratings} />
          </div>
          <div className="round-review">
            <details
              className="round-edits"
              ref={edits}
              onToggle={(event) => {
                if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' })
              }}
            >
              <summary>
                <Pencil size={16} aria-hidden />
                {cumulative ? '修改累計評價' : '修改本輪評價'}
              </summary>
              <span className="pl-sr" role="status">
                {message}
              </span>
              {ranking}
              {tools}
            </details>
            {nextButton && <div className="round-actions">{nextButton}</div>}
          </div>
        </section>
      ) : (
        <div className="tl-layout" data-complete={!current} onKeyDown={guardRepeat}>
          <section className="tl-hand" aria-label={current ? '目前媒體' : '評價結果'}>
            <div className="tl-dock">
              {round && <h1>從夯到拉</h1>}
              {current && (
                <span className="tl-progress">
                  {cumulative
                    ? '累計 ' + count + ' 家'
                    : earlier
                      ? '改評'
                      : (round ? '本輪 ' + (rated + omitted.length) : '已評 ' + count) + '/' + batch.length}
                  {round && !cumulative && !earlier && batch.length > 1 && batch.length <= 6 && (
                    <span className="tl-dots" aria-hidden>
                      {batch.map(({ id }) => (
                        <i
                          key={id}
                          data-current={id === current.id}
                          data-skipped={skipped.has(id)}
                          style={{ backgroundColor: tierColors[ratings[id]] }}
                        />
                      ))}
                    </span>
                  )}
                </span>
              )}
              <span className="pl-sr" role="status">
                {message}
              </span>
              {undoButton}
            </div>
            <div className="tl-question" data-pale={!!wordmark && paleMarks.has(row.id)}>
              {current ? (
                <button
                  className="tl-current"
                  aria-label={current.name + '，點選可換媒體，或拖到想放的等級'}
                  aria-keyshortcuts="ArrowUp ArrowDown"
                  onKeyDown={(event) => {
                    if (!drag.current && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))
                      levelKey(event)
                  }}
                  {...gesture(current, true)}
                >
                  <GripVertical size={21} />
                  {wordmark ? (
                    <img
                      draggable={false}
                      alt={current.name}
                      src={wordmark}
                      onError={() => markBroken(current.id)}
                      onLoad={({ currentTarget: img }) => {
                        if (img.naturalWidth <= 160) img.style.maxWidth = '160px'
                        else img.style.removeProperty('max-width')
                      }}
                    />
                  ) : (
                    <b>
                      <Logo media={current} size={42} />
                      {current.name}
                    </b>
                  )}
                </button>
              ) : (
                <b
                  className={round ? 'tl-end round-end' : 'tl-end'}
                  ref={summary}
                  tabIndex={-1}
                  role="status"
                >
                  <Check aria-hidden />
                  {round ? '本輪完成' : '都看過了'}
                </b>
              )}
              <span className="tl-instruction">
                {repeated && current && !moving && preview === undefined && !editing
                  ? '連點只算一次'
                  : preview !== undefined
                    ? '預選「' + tierLabels[preview] + '」 · Enter／空白鍵確認'
                    : moving
                      ? moving.over === undefined
                        ? '移到想放的等級'
                        : '放開排到「' + tierLabels[moving.over] + '」'
                      : !current
                        ? progress
                        : editing
                          ? '目前在「' + tierLabels[ratings[current.id]] + '」'
                          : (draftHint ?? '這家媒體的整體評價？')}
              </span>
            </div>
          </section>
          {ranking}
          {tools}
          <div className="tl-actions">
            {round && upcoming.length > 0 && (
              <div className="tl-upcoming" role="group" aria-label="接下來的媒體">
                <span>接下來</span>
                {upcoming.map((item) => (
                  <button key={item.id} aria-label={'先評' + item.name} title={item.name} {...gesture(item)}>
                    <Logo media={item} size={30} />
                  </button>
                ))}
              </div>
            )}
            {(!round || rated > 0) && (
              <button
                className={round ? 'pl-link tl-share' : 'pl-btn pl-main tl-share'}
                disabled={!count}
                aria-haspopup="dialog"
                onClick={() => {
                  sawPoster(true)
                  offerContinue(!!draft.friend)
                  open('poster')
                }}
              >
                <Images size={17} aria-hidden />
                {round ? '預覽圖卡' : count ? '分享圖卡 · ' + count + ' 家' : '評一家出圖'}
              </button>
            )}
          </div>
          {!round && waiting.length > 0 && (
            <div className="tl-catalog">
              <h2>
                待評 <span>{waiting.length}</span>
              </h2>
              <div>
                {waiting.map((m) => (
                  <button
                    key={m.id}
                    title={m.name}
                    aria-label={'選擇' + m.name}
                    aria-pressed={current?.id === m.id}
                    {...gesture(m)}
                  >
                    <Logo media={m} size={36} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {paired && panel !== 'news' && <ReportRail item={current} period={period} />}
      {moving && active && (
        <div aria-hidden className="tl-ghost" style={{ left: moving.x, top: moving.y }}>
          <Logo media={active} size={54} />
        </div>
      )}
      {isOpen && (
        <dialog
          ref={dialog}
          className="tl-sheet"
          aria-label={panel === 'poster' && !comparing ? '分享圖卡' : sheetTitle}
          onCancel={(event) => {
            if (cancelCardSwap(event.currentTarget)) event.preventDefault()
            else dismiss(false, canFold(event.currentTarget))
          }}
          onClick={(event) => {
            if (!outsideSheet(event) || cancelCardSwap(event.currentTarget)) return
            if (canFold(event.currentTarget)) dismiss(false, true)
          }}
        >
          <div className="pl-row pl-head">
            <b>
              {sheetTitle}
              {comparing && (
                <small className="pl-caption friend-privacy">
                  {canKeepCard ? '朋友卡僅存本頁' : comparePrivacy}
                </small>
              )}
              {!comparing && canContinue && <small className="pl-caption">續填保留朋友卡</small>}
            </b>
            {comparing &&
              (otherPoster !== undefined ? otherPoster : count > 0 && <PosterReturn seen={seenPoster} />)}
            {panel === 'poster' && !comparing && canContinue ? (
              <>
                <CompareReturn />
                <button className="pl-link pl-resume" onClick={() => dismiss(false, true)}>
                  繼續填寫
                </button>
              </>
            ) : comparing ? (
              <FriendClose
                close={() => dismiss()}
                fold={canKeepCard ? () => dismiss(false, true) : undefined}
              />
            ) : (
              <button aria-label="關閉" onClick={() => dismiss()}>
                <X size={20} />
              </button>
            )}
          </div>
          {panel === 'privacy' ? (
            <>
              {round && (
                <button className="pl-btn" onClick={round.scale}>
                  切換到媒體立場
                </button>
              )}
              {privacy(() => dismiss())}
            </>
          ) : panel === 'news' && current ? (
            <Reference
              item={current}
              period={period}
              close={() => dismiss()}
              skip={
                !editing
                  ? () => {
                      dismiss(true)
                      place(current.id)
                    }
                  : undefined
              }
              tier={{
                level: ratings[current.id],
                assign: (level) => {
                  dismiss(true)
                  place(current.id, level)
                },
              }}
            />
          ) : panel === 'poster' ? (
            <>
              {count > 0 && (
                <TierPreview ratings={ratings} batch={round?.batch} comparing={comparing} scope={scope} />
              )}
              <details
                open={comparing}
                className="pl-detail tl-compare sp-friends"
                onToggle={(e) => {
                  if (e.currentTarget !== e.target) return
                  const element = e.currentTarget
                  compare(element.open)
                  if (!element.open) {
                    sawPoster(true)
                    offerContinue(hasComparison(element))
                  } else element.scrollIntoView({ block: 'start' })
                }}
              >
                <summary hidden={!count}>
                  <UsersRound size={18} aria-hidden />
                  {canContinue ? '繼續比對' : round ? '比對答案' : '傳文字卡，和朋友比'}
                </summary>
                <Friends
                  active={comparing}
                  initialCard={draft.friend?.text}
                  onCross={onCross}
                  tierSkipped={skipped}
                  answers={answers}
                  ratings={ratings}
                  period={period}
                  selection={selection}
                  reply={reply}
                />
              </details>
            </>
          ) : (
            <>
              <input
                type="search"
                aria-label="搜尋媒體"
                placeholder="搜尋媒體"
                value={query}
                onKeyDown={pickerKey}
                onChange={(e) => {
                  search(e.target.value)
                  if (e.target.value) expand(true)
                }}
              />
              {round && panel === 'choose' && (
                <div className="pl-themes">
                  <button aria-pressed={!all} onClick={() => expand(false)}>
                    本輪 {batch.length} 家
                  </button>
                  <button aria-pressed={all} onClick={() => expand(true)}>
                    全部 {media.length} 家
                  </button>
                </div>
              )}
              {round && panel === 'choose' && all && options.length > 0 && (
                <small>點選未評媒體會加入本輪</small>
              )}
              {!options.length && <p role="status">找不到符合的媒體</p>}
              {options.map((m) => (
                <button
                  className="pl-pick"
                  onKeyDown={pickerKey}
                  key={m.id}
                  aria-pressed={current?.id === m.id}
                  onClick={(e) => choose(m, !e.detail)}
                >
                  <Logo media={m} size={32} />
                  <b>{m.name}</b>
                  <small>{skipped.has(m.id) ? '已略過' : (tierLabels[ratings[m.id]] ?? '待評')}</small>
                </button>
              ))}
            </>
          )}
        </dialog>
      )}
    </main>
  )
}
