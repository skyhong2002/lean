import './play.css'
import { nextRound, outletRound, shortNames, surveyURL } from './outletRound'
import { useSheetBack } from './useSheetBack'
import { createRoot } from 'react-dom/client'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type MouseEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  CircleHelp,
  UsersRound,
  Pencil,
  LockKeyhole,
  GalleryHorizontalEnd,
  Layers,
  Search,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { Wordmark } from '../art/Art'
import { observationPeriod } from '../model'
import { bundle, Logo, matchesMedia, media, recommended } from './Logo'
import SlideCard from './SlideCard'
import ScaleBoard from './ScaleBoard'
import ScaleShare, { type PosterScope } from './ScaleShare'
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
} from './FriendResults'
import { scalePoster, type PosterFormat, type PosterTheme } from './scalePoster'
import { spectrum } from './posterTraffic'
import { tierTheme } from './tierPoster'
import { labels, pickerKey, focusPicker, type Ratings, type Point } from './scale'
import AiRoundPanel from './AiRoundPanel'
import { Reference } from './Reference'
import TierList, { TierPreview, useTierDraft } from './TierList'
import './Report.css'
import { LiveHome, MissingDeck } from './LiveHome'
import { LiveAccount } from './LiveAccount'
import { ScalePublic, TierCommunity } from './TierPublic'

const production = import.meta.env.MODE === 'production-play'
const boards = [SlideCard, ScaleBoard]
const get = (id: string) => media.find((m) => m.id === id)!
const roster = media.map((m) => m.id)
const period = observationPeriod()
type Panel = 'preview' | 'ai' | 'help' | 'news' | 'list' | 'result' | 'friends'
const titles = {
  preview: '分享圖卡示意',
  ai: 'AI 加題',
  help: production ? '玩法與隱私說明' : '玩法與匿名說明',
  news: '報導',
  list: '挑一家媒體',
  result: '預覽圖卡',
  friends: '預覽圖卡',
}

function Sheet({
  close,
  onCancel,
  title,
  resume,
  complete,
  hasDraftCard,
  canPreview,
  otherPoster,
  backToCompare,
  startComparing,
  children,
}: {
  close: () => void
  onCancel: () => void
  title: string
  resume?: (card: string) => void
  complete?: boolean
  hasDraftCard?: boolean
  canPreview?: boolean
  otherPoster?: ReactNode
  backToCompare?: boolean
  startComparing?: boolean
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [warning, warn] = useState<{ text: string; continuing: boolean }>()
  const [comparing, setComparing] = useState(false)
  const heading = comparing ? '比對文字卡' : title
  const canKeepCard = !!resume && (localComparison || otherPoster === undefined)
  const canFold = comparing && canKeepCard
  const [seenPoster, setSeenPoster] = useState(!startComparing)
  const [hasCard, rememberCard] = useState(!!hasDraftCard)
  function finish(continuing: boolean) {
    if (!continuing || !resume) return close()
    const field = dialog.current?.querySelector<HTMLTextAreaElement>('#sp-pasted[aria-invalid=false]')
    resume(field?.value ?? '')
  }
  function dismissPreview(backdrop = false, continuing = false) {
    const sheet = dialog.current
    // A deliberate close discards the paste in either view. Protect a
    // hidden comparison on an accidental tap outside the preview. Native
    // details.open changes before its asynchronous toggle event.
    if (sheet && title === titles.result) {
      const fields = []
      if (sheet.querySelector<HTMLInputElement>('.sp-author input:not([data-exported=true])')?.value)
        fields.push('署名')
      if (backdrop && sheet.querySelector('.sp-friends:not([open]) .friend-reset')) fields.push('比對文字')
      if (fields.length) {
        warn({ text: '離開將清除' + fields.join('與'), continuing })
        requestAnimationFrame(() =>
          sheet.querySelector<HTMLButtonElement>('.pl-head .pl-resume')?.focus({ preventScroll: true }),
        )
        return
      }
    }
    finish(continuing)
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.scrollTop = 0
    focusPicker(el)
    function showMode(e: Event) {
      const section = e.target
      if (section instanceof HTMLDetailsElement && section.matches('.sp-friends')) {
        setComparing(section.open)
        if (!section.open) setSeenPoster(true)
        rememberCard(!section.open && hasComparison(section))
      }
    }
    el.addEventListener('toggle', showMode, true)
    return () => {
      el.removeEventListener('toggle', showMode, true)
      el.close()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={heading}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
        if (cancelCardSwap(event.currentTarget)) return
        if (warning) finish(warning.continuing)
        else dismissPreview(false, canKeepCard && openComparison(event.currentTarget))
      }}
      onClick={(event) => {
        if (!outsideSheet(event) || cancelCardSwap(event.currentTarget)) return
        // Tapping the backdrop must never discard a valid comparison.
        if (openComparison(event.currentTarget)) {
          if (canKeepCard) dismissPreview(false, true)
          return
        }
        dismissPreview(true)
      }}
    >
      <div className="pl-row pl-head">
        <b>
          {heading}
          {title === titles.result && (!production || !!warning || comparing || hasCard) && (
            <small className="pl-caption" role="status">
              {warning?.text ||
                (comparing ? (
                  <span className="friend-privacy">{canFold ? '朋友卡僅存本頁' : comparePrivacy}</span>
                ) : hasCard ? (
                  resume ? (
                    '續填保留朋友卡'
                  ) : (
                    '離開將清除比對文字'
                  )
                ) : (
                  '兩側為所選媒體的流量占比'
                ))}
            </small>
          )}
        </b>
        {comparing &&
          !warning &&
          (otherPoster !== undefined ? otherPoster : canPreview && <PosterReturn seen={seenPoster} />)}
        {title === titles.result && !comparing && hasCard && <CompareReturn />}
        {backToCompare || (resume && !comparing && (!complete || hasCard)) || warning ? (
          <button
            className="pl-link pl-resume"
            onClick={() => (warning ? finish(warning.continuing) : dismissPreview(false, !!resume))}
            data-confirm={!!warning}
            onBlur={() => warn(undefined)}
          >
            {!hasCard && <ArrowLeft size={16} aria-hidden />}{' '}
            {warning ? '確認離開' : backToCompare ? '回比對' : '繼續填寫'}
          </button>
        ) : comparing ? (
          <FriendClose
            close={() => dismissPreview()}
            fold={canFold ? () => dismissPreview(false, true) : undefined}
          />
        ) : (
          <button aria-label="關閉" onClick={() => dismissPreview()}>
            <X size={22} />
          </button>
        )}
      </div>
      {children}
    </dialog>
  )
}
function List({
  answers,
  jump,
  skippedOnly,
  current,
  batch,
}: {
  batch?: typeof media
  current?: string
  answers: Ratings
  skippedOnly: boolean
  jump: (id: string) => void
}) {
  const [q, search] = useState('')
  const [group, filter] = useState(skippedOnly ? 3 : batch ? 4 : 0)
  const options = ['全部', '未填', '已填', '略過', batch ? '本輪' : '前 ' + bundle.ranked.length]
  const visible = (batch && (group === 4 || (skippedOnly && group === 3)) ? batch : media).filter(
    (m) =>
      [
        true,
        answers[m.id] === undefined,
        typeof answers[m.id] === 'number',
        answers[m.id] === 'skip',
        !!batch || bundle.ranked.includes(m.id),
      ][group] && matchesMedia(m, q),
  )
  return (
    <>
      <input
        type="search"
        placeholder="搜尋名稱或簡稱"
        aria-label="搜尋媒體"
        onKeyDown={pickerKey}
        value={q}
        onChange={(e) => {
          search(e.target.value)
          if (batch && group === 4 && e.target.value) filter(0)
        }}
      />
      <div className="pl-themes">
        {options.map((name, i) => (
          <button key={name} aria-pressed={group === i} onClick={() => filter(i)}>
            {name}
          </button>
        ))}
      </div>
      {visible.length ? (
        <small>
          {visible.length} 家 · {batch && group !== 4 ? '點選會加入本輪' : '點選前往作答或修改'}
        </small>
      ) : (
        <div className="pl-empty" role="status">
          <p>
            {q
              ? '找不到符合的媒體'
              : ['', '全部都看過了', '還沒填過媒體', '還沒略過媒體', '本期沒有上榜媒體'][group]}
          </p>
          <button
            className="pl-btn"
            onClick={() => {
              search('')
              filter(0)
            }}
          >
            顯示全部媒體
          </button>
        </div>
      )}
      {visible.map((m) => (
        <button
          className="pl-pick"
          key={m.id}
          aria-current={current === m.id ? 'true' : undefined}
          onKeyDown={pickerKey}
          onClick={() => jump(m.id)}
        >
          <Logo media={m} size={33} />
          <b>{m.name}</b>
          <small>{describe(answers[m.id])}</small>
          <ArrowRight size={16} />
        </button>
      ))}
    </>
  )
}
function describe(value: Ratings[string]) {
  return value === 'skip' ? '略過' : value === undefined ? '未填' : labels[value]
}
type Selection = {
  ids: string[]
  pool: Set<string>
  previous: string[]
  restoreAuto?: boolean
  cleared?: ReadonlySet<string>
}
type Change = { id: string; before: Ratings[string]; removedFrom?: Selection }
function exclude(scope: Selection, key: string) {
  return {
    ...scope,
    restoreAuto: false,
    // A shortcut may offer a cleared selection, never an outlet
    // which the reader had explicitly left out.
    cleared: scope.ids.includes(key) ? new Set(scope.cleared).add(key) : scope.cleared,
    ids: scope.ids.filter((id) => id !== key),
    previous: scope.previous.filter((id) => id !== key),
  }
}
type DraftTarget = '立場' | '評價' | '全部'
function ClearDrafts({
  current,
  hasScale,
  hasTier,
  clear,
}: {
  current: '立場' | '評價'
  hasScale: boolean
  hasTier: boolean
  clear: (target: DraftTarget) => void
}) {
  const [confirm, ask] = useState<DraftTarget>()
  const askedAt = useRef(0)
  const button = (target: DraftTarget) => (
    <button
      className="pl-btn"
      aria-describedby={confirm === target ? 'pl-erase-warning' : undefined}
      disabled={!hasScale && !hasTier}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}
      onClick={(event) => {
        if (confirm !== target) {
          askedAt.current = event.timeStamp
          ask(target)
        } else if (!event.detail || event.timeStamp - askedAt.current >= 250) {
          clear(target)
        }
      }}
    >
      {confirm === target
        ? '確定清除' + (target === '全部' ? '兩份' : target) + '草稿？'
        : '清除' + target + '草稿'}
    </button>
  )
  return (
    <div className="pl-row pl-reset">
      {hasScale && button('立場')}
      {hasTier && button('評價')}
      {hasScale && hasTier && button('全部')}
      {!hasScale && !hasTier && button(current)}
      {confirm && (
        <small id="pl-erase-warning" role="status">
          清除後無法復原
        </small>
      )}
    </div>
  )
}

function Play() {
  const sheetTap = useRef<{ x: number; y: number; time: number; picked: boolean } | undefined>(undefined)
  const cardTap = useRef<{ x: number; y: number; time: number; picked: boolean } | undefined>(undefined)
  const pressedOutside = useRef(false)
  const interaction = useRef<'answer' | 'skip' | 'pointer' | false>(false)
  // A second tap on a dismissed sheet must not rate or undo whatever was underneath.
  function guardReturn(event: MouseEvent) {
    interaction.current =
      event.type !== 'click' || event.detail
        ? 'pointer'
        : event.target instanceof Element && event.target.closest('.slide-skip')
          ? 'skip'
          : 'answer'
    if (event.type === 'pointerdown') {
      pressedOutside.current = !panel
      if (production && !panel && mode === 0 && !recap)
        cardTap.current = { x: event.clientX, y: event.clientY, time: performance.now(), picked: false }
    }
    if (panel) {
      if (event.type === 'click' && event.detail) {
        // A final answer opens the preview on pointerup. Its delayed synthetic
        // click must not hit a control in the newly opened dialog.
        if (pressedOutside.current) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        sheetTap.current = {
          x: event.clientX,
          y: event.clientY,
          time: performance.now(),
          picked: panel === 'list' && event.target instanceof Element && !!event.target.closest('.pl-pick'),
        }
      }
      return
    }
    const last = sheetTap.current
    if (!last) return
    // A keyboard action between clicks ends the previous pointer sequence.
    if (event.type === 'click' && !event.detail) {
      sheetTap.current = undefined
      return
    }
    // A picker row can sit directly above the newly selected outlet's
    // reports. Allow a quick lookup but keep the full guard on all edits.
    const lookup = last.picked && event.target instanceof Element && event.target.closest('.slide-news')
    if (
      !lookup &&
      performance.now() - last.time < 330 &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) <= 24
    ) {
      event.preventDefault()
      event.stopPropagation()
    } else {
      sheetTap.current = undefined
    }
  }
  const undoAfter = useRef(-Infinity)
  const [mode, switchTo] = useState(() =>
    location.hash === '#board' || document.documentElement.hasAttribute('data-open-board') ? 1 : 0,
  )
  // Remember the whole pool as it was at the last explicit selection,
  // so a previously excluded outlet is never suggested as a new answer.
  const [scope, setScope] = useState<Selection>()
  const [draftCard, holdCard] = useState<ReturnType<typeof resumeCard>>()
  const selection = scope?.ids
  const [posterScope, setPosterScope] = useState<PosterScope>('round')
  const [format, setFormat] = useState<PosterFormat>()
  const [logos, setLogos] = useState(true)
  const [full, setFull] = useState(() => new Set(media.map((m) => m.id)))
  const [posterTheme, setTheme] = useState<PosterTheme>()
  const theme = posterTheme ?? tierTheme()
  const [id, select] = useState(production && recommended.length ? recommended[0] : media[0].id)
  const [resume, remember] = useState<string>()
  const [jumpId, locate] = useState(0)
  const [round, pickRound] = useState<number>()
  const rounds = bundle.rounds ?? []
  const [panel, open] = useState<Panel | undefined>(() =>
    production && location.hash === '#friends'
      ? 'friends'
      : !production && (location.hash === '#ai' || document.documentElement.hasAttribute('data-open-ai'))
        ? 'ai'
        : undefined,
  )
  const [subject, focus] = useState(id)
  const [home, showHome] = useState(
    () =>
      production &&
      (!recommended.length ||
        (!['#tier', '#play', '#board', '#friends'].includes(location.hash) &&
          !location.pathname.startsWith('/play/'))),
  )
  const [roundIds, setRoundIds] = useState<string[] | undefined>(() =>
    production && !home ? recommended : undefined,
  )
  // One list for in-progress previews, final images, invitations and text cards.
  // Do not carry an earlier answer into a new round without an explicit choice.
  const posterSelection = useMemo(() => {
    if (!roundIds || posterScope === 'custom') return selection
    if (posterScope === 'all') return undefined
    return roundIds.filter((key) => !selection || selection.includes(key))
  }, [roundIds, posterScope, selection])
  // Hash-only invitation navigation can reuse an already open document.
  // Keep drafts but drop the previous round and let the new invitation select its mode.
  const [invitation, setInvitation] = useState(() => location.hash)
  useLayoutEffect(() => {
    if (!production) return
    function follow(event: HashChangeEvent) {
      if (event.newURL !== location.href || !/^#\/(play|contribute)\//.test(location.hash)) return
      setPosterScope('round')
      setInvitation(location.hash)
      setRoundIds(undefined)
      showHome(true)
      setTier(false)
      switchTo(0)
      open(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  const batch = roundIds?.map(get) ?? media
  const [reviewing, review] = useState(false)
  function include(key: string) {
    if (roundIds && !roundIds.includes(key)) setRoundIds([...roundIds, key])
  }
  const [fromTierHome, rememberTierHome] = useState(() => production && location.hash === '#tier')
  const tierDraft = useTierDraft()
  const [tier, setTier] = useState(
    () => (!home && location.hash === '#tier') || document.documentElement.hasAttribute('data-open-tier'),
  )
  const { ratings: ranking } = tierDraft
  const [desktop, setDesktop] = useState(
    () => matchMedia('(min-width: 960px) and (min-height: 600px)').matches,
  )
  // On wide screens, start with the current round. Readers can explicitly
  // replace it with the outlet directory or reporting for this question.
  const [showSide, toggleSide] = useState<'round' | 'list' | 'news'>(production ? 'round' : 'news')
  const paired = mode === 0 && desktop && !tier
  useLayoutEffect(() => {
    const wide = matchMedia('(min-width: 960px) and (min-height: 600px)')
    const size = () => setDesktop(wide.matches)
    wide.addEventListener('change', size)
    return () => wide.removeEventListener('change', size)
  }, [])
  function changeTier(on: boolean) {
    setTier(on)
    window.scrollTo(0, 0)
    if (!on && !home)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLButtonElement>('.pl-top .pl-tier, .pl-top .pl-icon')
          ?.focus({ preventScroll: true }),
      )
  }
  const [reverted, setReverted] = useState<{ name: string; status: string }>()
  const [{ answers, history }, update] = useState<{ answers: Ratings; history: Change[] }>({
    answers: {},
    history: [],
  })
  // Edit, jump and undo can replace the focused control, including after touch.
  // Preserve normal dialog focus restoration when the current answer did not change.
  useLayoutEffect(() => {
    const action = interaction.current
    if (!action) return
    interaction.current = false
    if (panel || tier) return
    if (action === 'pointer') {
      // Keep keyboard navigation ready without drawing a focus ring after a swipe.
      const options = { preventScroll: true, focusVisible: false }
      if (mode === 0) document.querySelector<HTMLElement>('.slide-scale')?.focus(options)
      return
    }
    // A second keyboard activation must skip the next outlet, not select
    // the midpoint. Editing a rated outlet still restores scale focus.
    if (action === 'skip') {
      const skip = document.querySelector<HTMLButtonElement>('.slide-skip')
      if (skip) {
        skip.focus({ preventScroll: true })
        return
      }
    }
    // On a fresh card another Enter must not silently commit the midpoint.
    // Let Tab reach the middle key explicitly and keep arrow previews available.
    const currentRow = document.querySelector('.sb-row[data-current="true"]')
    const control = currentRow
      ? (currentRow.querySelector<HTMLInputElement>('input:checked') ??
        currentRow.querySelector<HTMLInputElement>('input'))
      : (document.querySelector<HTMLButtonElement>('.slide-scale [aria-checked="true"]') ??
        document.querySelector<HTMLElement>('.slide-scale'))
    control?.focus({ preventScroll: true })
  }, [answers, id, jumpId, mode])
  const answered = media.filter((m) => typeof answers[m.id] === 'number')
  const skipped = media.filter((m) => answers[m.id] === 'skip')
  const roundSkipped = batch.filter((m) => answers[m.id] === 'skip')
  const roundAnswered = batch.filter((m) => typeof answers[m.id] === 'number')
  const seenAll = roundAnswered.length + roundSkipped.length === batch.length
  const tierComplete = batch.every((m) => ranking[m.id] !== undefined || tierDraft.skipped.has(m.id))
  const allRounds = posterScope === 'all' && roundAnswered.length > 0 && answered.length > roundAnswered.length
  const revisingEarlier = allRounds && reviewing
  const editList = allRounds ? answered : batch
  const recap = production && !home && !tier && seenAll && !reviewing && mode === 0
  const upcoming = nextRound(recommended, (key) =>
    tier ? ranking[key] !== undefined || tierDraft.skipped.has(key) : answers[key] !== undefined,
  )
  useLayoutEffect(() => {
    if (recap) document.querySelector<HTMLElement>('.round-end h1')?.focus()
  }, [recap])
  useLayoutEffect(() => {
    if (!production || recap || home || tier) return
    const row = document.querySelector<HTMLElement>('.round-queue .round-list [aria-current]')
    if (row) row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const current = document.querySelector<HTMLElement>('.round-strip [aria-current]')
    if (current && current.parentElement) {
      const strip = current.parentElement
      strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2
    }
  }, [id, paired, home, tier, recap, showSide])
  const Board = boards[mode]
  const OtherMode = mode ? GalleryHorizontalEnd : Layers
  const close = () => {
    if (panel === 'friends' || panel === 'result') holdCard(undefined)
    pickRound(undefined)
    open(undefined)
  }
  function continueWriting(text: string) {
    holdCard(resumeCard(text, period, false))
    open(undefined)
  }
  // Switching the menu to the board replaces that layer. A sheet on
  // the board adds another step, so Back never skips over the board.
  function backFromPanel() {
    // Browser Back isn't a double tap on a dismiss button. The next tap
    // is intentional even if it lands under a previously used control.
    sheetTap.current = undefined
    close()
  }
  function startRound(toTier: boolean, key?: string, ids?: string[]) {
    if (ids || key || !roundIds) {
      const batchIds = outletRound(roster, key, ids ?? recommended)
      if (!batchIds.length) return
      setPosterScope('round')
      setRoundIds(batchIds)
      const target = key && batchIds.includes(key) ? key : undefined
      tierDraft.select(toTier ? target : undefined)
      select((!toTier && target) || batchIds.find((k) => answers[k] === undefined) || batchIds[0])
      remember(undefined)
      review(!toTier && !!target && answers[target] !== undefined)
      setReverted(undefined)
      locate((n) => n + 1)
    }
    toggleSide(production ? 'round' : 'news')
    showHome(false)
    changeTier(toTier)
  }
  function dashboard() {
    // A completed round returns to its summary on the next visit. In-progress
    // rounds retain their exact card, including an unfinished correction.
    if (seenAll) review(false)
    if (tierComplete) tierDraft.select(undefined)
    if (mode === 1) resumeCards()
    rememberTierHome(tier)
    setTier(false)
    showHome(true)
    window.scrollTo(0, 0)
  }
  useSheetBack(production && !home, dashboard)
  useSheetBack(tier && !fromTierHome, () => changeTier(false))
  // Advancing only makes sense after a rating on the board. Opening and
  // closing it, undoing, or explicitly picking an outlet must preserve the edit.
  const boardPick = useRef<number | undefined>(undefined)
  function resumeCards() {
    switchTo(0)
    if (seenAll) review(false)
    const advance = boardPick.current === jumpId
    boardPick.current = undefined
    if (!advance || answers[id] === undefined) return
    review(false)
    const i = batch.findIndex((m) => m.id === id)
    const pending = [...batch.slice(i + 1), ...batch.slice(0, i)].find((m) => answers[m.id] === undefined)
    if (pending) select(pending.id)
  }
  function finishBoard() {
    const completed = seenAll && boardPick.current === jumpId
    close()
    resumeCards()
    if (completed && !production) open(answered.length ? 'result' : 'list')
  }
  function selectOnBoard(key: string) {
    boardPick.current = jumpId
    select(key)
  }
  // The rating game replaces the board in history while it is visible.
  useSheetBack(!tier && (mode === 1 || !!panel), mode === 1 ? resumeCards : backFromPanel)
  useSheetBack(mode === 1 && !!panel, backFromPanel)
  const [cross, setCross] = useState(false)
  const [showOther, viewOther] = useState(false)
  useSheetBack(showOther, () => viewOther(false))
  function rate(key: string, value: Ratings[string]) {
    undoAfter.current = -Infinity
    setReverted(undefined)
    const before = answers[key]
    if (before === value) return
    if (allRounds && typeof value !== 'number' && roundAnswered.length === 1 && roundAnswered[0].id === key)
      setPosterScope('round')
    // Clearing an answer also revokes its inclusion and any pending restore.
    // An explicit choice creates a fresh pool so later undo respects that choice.
    const removedFrom = scope && typeof before === 'number' && typeof value !== 'number' ? scope : undefined
    if (removedFrom) setScope(exclude(removedFrom, key))
    update({ answers: { ...answers, [key]: value }, history: [...history, { id: key, before, removedFrom }] })
  }
  function undo(event: MouseEvent) {
    if (event.detail && event.timeStamp < undoAfter.current) return
    const last = history.at(-1)
    if (!last) return
    // Keep a rapid double tap from erasing a restored answer, while
    // allowing a deliberate tap on the newly labelled removal action.
    undoAfter.current = event.timeStamp + (last.before === undefined ? 165 : 140)
    // Going back through a clear still belongs to the original edit session,
    // even when the user jumped into the middle of the roster.
    const back = resume ?? id
    remember(
      mode === 0 && last.before !== undefined && answers[back] === undefined && back !== last.id
        ? back
        : undefined,
    )
    locate((n) => n + 1)
    if (!allRounds || last.before === undefined) include(last.id)
    review(last.before !== undefined)
    select(last.id)
    if (last.removedFrom && scope?.pool === last.removedFrom.pool) setScope(last.removedFrom)
    else if (scope && typeof last.before !== 'number') setScope(exclude(scope, last.id))
    setReverted({
      name: get(last.id).name,
      status:
        last.before === undefined ? '已撤銷' + describe(answers[last.id]) : '已回到' + describe(last.before),
    })
    update({ answers: { ...answers, [last.id]: last.before }, history: history.slice(0, -1) })
  }
  function next(key: string, value: Point | 'skip') {
    review(false)
    const back = resume
    remember(undefined)
    if (back && answers[back] === undefined && key !== back) return select(back)
    const i = batch.findIndex((m) => m.id === key)
    const remaining = [...batch.slice(i + 1), ...batch.slice(0, i)]
    const pending =
      remaining.find((m) => answers[m.id] === undefined) ??
      (!production && answers[key] !== undefined
        ? remaining.find((m) => answers[m.id] === 'skip')
        : undefined)
    if (pending) return select(pending.id)
    if (production) {
      // The final tap can expose Share, Undo or the next round under a finger.
      if (!panel && interaction.current === 'pointer') sheetTap.current = cardTap.current
      return
    }
    if (answered.some((m) => m.id !== key) || value !== 'skip') open('result')
    else open('list')
  }
  const item = get(subject)
  const lastChange = history.at(-1)
  const recent = lastChange?.id
  const undoRemovesAnswer =
    !!reverted &&
    mode === 0 &&
    recent === id &&
    typeof answers[id] === 'number' &&
    lastChange?.before === undefined
  const undoLabel = !reverted
    ? '撤銷'
    : !undoRemovesAnswer
      ? '再撤一步'
      : selection?.includes(id)
        ? '撤答並移出'
        : '撤掉此答'
  const fillingSkipped = mode === 0 && seenAll && answers[id] === 'skip'
  const feedback =
    reverted ||
    (recent &&
      (mode !== 0 ||
        fillingSkipped ||
        answers[id] === undefined ||
        (recent === id && (seenAll || (!resume && lastChange?.before !== undefined)))))
  const first = answered.length === 0
  // Explain the lifetime once when there is actually something to lose.
  // Use the existing feedback space, never cover an answer or block play.
  const begun = !first || Object.keys(ranking).length > 0
  const [warned, setWarned] = useState(false)
  useLayoutEffect(() => {
    if (production || !begun || warned) return
    const timer = window.setTimeout(() => setWarned(true), 2900)
    return () => window.clearTimeout(timer)
  }, [begun, warned])
  const draftHint = !production && begun && !warned ? '重整會清除草稿' : undefined
  const hasDraft = !first || skipped.length > 0
  const hasTierDraft = tierDraft.skipped.size > 0 || Object.keys(ranking).length > 0
  useLayoutEffect(() => {
    if (hasDraft || history.length || !reverted) return
    const timer = window.setTimeout(() => setReverted(undefined), 1400)
    return () => window.clearTimeout(timer)
  }, [hasDraft, history.length, reverted])
  useLayoutEffect(() => {
    if (!hasDraft && !hasTierDraft) return
    function confirmLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirmLeaving)
    return () => window.removeEventListener('beforeunload', confirmLeaving)
  }, [hasDraft, hasTierDraft])
  const revisit = !!(seenAll && roundSkipped.length && mode === 0)
  const progress = production
    ? roundAnswered.length + roundSkipped.length + '/' + batch.length
    : revisit
      ? '待補 ' + skipped.length
      : seenAll
        ? '已看完'
        : !first
          ? answered.length + '/' + media.length
          : skipped.length
            ? '略過 ' + skipped.length
            : '0/' + media.length
  const editing = mode === 0 && answers[id] !== undefined && !fillingSkipped
  const chosen = answered.filter((m) => !posterSelection || posterSelection.includes(m.id)).length
  // Sample the latest distinct answers in the automatically selected poster.
  // Keep the explicit scope message in its place for custom lists.
  const fan = new Set<string>()
  if (mode === 0 && !editing && !selection && logos && chosen) {
    for (let n = history.length - 1; n >= 0 && fan.size < 5; n--) {
      const key = history[n].id
      if (typeof answers[key] === 'number' && (!posterSelection || posterSelection.includes(key))) fan.add(key)
    }
  }
  const fixedAll = !!selection && chosen > 0 && chosen === answered.length
  function jumpToMedia(key: string, fromHistory = false) {
    if (!fromHistory) include(key)
    review(answers[key] !== undefined)
    remember(
      mode === 0 && answers[key] !== undefined
        ? (resume ?? (answers[id] === undefined ? id : undefined))
        : undefined,
    )
    select(key)
    setReverted(undefined)
    locate((n) => n + 1)
    if (panel) close()
  }
  const picker = (
    <button
      className="pl-progress"
      aria-pressed={paired ? showSide === 'list' : undefined}
      onClick={() => {
        if (!paired) return open('list')
        if (production && showSide === 'list') return toggleSide('round')
        toggleSide('list')
        requestAnimationFrame(() => {
          const search = document.querySelector<HTMLInputElement>('.pl-directory input')
          if (search && matchMedia('(pointer: fine)').matches && !document.querySelector('dialog[open]')) {
            search.focus()
            search.select()
          }
        })
      }}
      aria-label={
        (production ? '找媒體，' : progress ? '挑媒體 ' + progress + '，' : '挑媒體，') +
        '已填 ' +
        roundAnswered.length +
        (first && roundSkipped.length > 0 && !seenAll ? ' 家' : ' 家，略過 ' + roundSkipped.length + ' 家') +
        '，共 ' +
        batch.length +
        ' 家，可改答'
      }
    >
      <Search size={17} aria-hidden />
      {production ? '找媒體' : '挑媒體'}
      {!!progress && !(production && paired) && <small>{progress}</small>}
    </button>
  )
  const pending = resume ?? batch.find((m) => answers[m.id] === undefined)?.id
  const editLast = mode === 0 && recent && recent !== id && !reverted
  const displayed = editing ? id : !reverted && feedback ? recent : undefined
  const excluded =
    displayed &&
    typeof answers[displayed] === 'number' &&
    scope &&
    !scope.ids.includes(displayed) &&
    (editing || !scope.pool.has(displayed) || scope.cleared?.has(displayed))
  const freshCount =
    scope && !editing ? answered.filter((m) => !scope.pool.has(m.id) && !scope.ids.includes(m.id)).length : 0
  const lastLabel =
    reverted ??
    (recent
      ? {
          name: get(recent).name,
          status: answers[recent] === undefined ? '已清除' : describe(answers[recent]),
        }
      : undefined)
  const lastContent = lastLabel && (
    <>
      {!reverted && recent && <Logo media={get(recent)} size={28} />}
      <span className="pl-last">
        <span title={lastLabel.name}>{shortNames[lastLabel.name] ?? lastLabel.name}</span>
        <b title={lastLabel.status}>{lastLabel.status.startsWith('已撤銷') ? '已撤銷' : lastLabel.status}</b>
      </span>
    </>
  )
  const read = (key: string) => {
    focus(key)
    open('news')
  }
  function answerFriend(key: string, isTier: boolean, value: Point) {
    // While the comparison is open, only a new reply can replace this
    // undo action. Preserve the original edit and skipped-outlet positions.
    if (isTier) {
      tierDraft.place(key, value)
      return () => {
        tierDraft.change(ranking)
        tierDraft.select(tierDraft.selected)
        tierDraft.record(tierDraft.history)
        tierDraft.announce(tierDraft.message)
        tierDraft.skip(tierDraft.skipped)
      }
    }
    rate(key, value)
    if (typeof answers[key] !== 'number' && (id === key || resume === key)) {
      const index = batch.findIndex((m) => m.id === key)
      const next = [...batch.slice(index + 1), ...batch.slice(0, index)].find(
        (m) => answers[m.id] === undefined,
      )
      if (id === key) {
        if (next) select(next.id)
        remember(undefined)
      } else remember(next?.id)
    }
    return () => {
      update({ answers, history })
      remember(resume)
      select(id)
      setReverted(reverted)
      // The reader may have customized the poster since the reply.
      if (typeof answers[key] !== 'number') {
        setScope((current) =>
          current && (current.ids.includes(key) || current.previous.includes(key))
            ? exclude(current, key)
            : current,
        )
      }
    }
  }
  const sources = (
    <details className="pl-detail">
      <summary>資料來源與期間</summary>
      <p>
        報導參考期間 {period}。共 {media.length} 家。
        {production ? (
          recommended.length ? (
            <>
              精選 {recommended.length} 家是
              <a href={surveyURL} target="_blank" rel="noopener noreferrer">
                正常新聞調查
              </a>
              與網站雷達新聞流量前 30 名的交集。只採用名單，不採用調查分數。
            </>
          ) : (
            '目前沒有精選名單，可自選媒體。'
          )
        ) : bundle.month ? (
          <>
            前 {bundle.ranked.length} 家依網站雷達 {bundle.month.slice(0, 4)} 年 {bundle.month.slice(4)}{' '}
            月新聞榜選出。若榜首為 Yahoo，作答時排在第四家。
          </>
        ) : (
          '目前無法取得網站雷達排行，依完整目錄作答。'
        )}
        名單擷取於 {new Date(bundle.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}（台北）。
      </p>
      <p>
        報導取自新文易數。近 28
        天優先挑選議政相關報導，最多三篇，略過標為娛樂的文章。優先列出與他家標題不同、有同議題可對照的報導。自行搜尋可看最多五篇。
      </p>
      <p>圖示取自新文易數、有影及媒體官網，權利歸各權利人。{!production && '請勿轉傳試用檔。'}</p>
    </details>
  )
  const [cleared, notifyClear] = useState<DraftTarget>()
  useLayoutEffect(() => {
    if (!cleared) return
    const timer = setTimeout(() => notifyClear(undefined), 1750)
    return () => clearTimeout(timer)
  }, [cleared])
  const clearedNotice = cleared && (
    <span className="pl-cleared" role={tier ? undefined : 'status'}>
      已清除{cleared}草稿
    </span>
  )
  const clearDrafts = (dismiss: () => void) => (
    <ClearDrafts
      current={tier ? '評價' : '立場'}
      hasScale={hasDraft || !!history.length || !!draftCard || !!tierDraft.friend?.cross}
      hasTier={hasTierDraft || !!tierDraft.history.length || !!tierDraft.friend || !!draftCard?.cross}
      clear={(target) => {
        notifyClear(target)
        if (target !== '評價' || draftCard?.cross) holdCard(undefined)
        if (target !== '立場' || tierDraft.friend?.cross) tierDraft.holdFriend(undefined)
        if (target !== '評價') {
          remember(undefined)
          setScope(undefined)
          setReverted(undefined)
          update({ answers: {}, history: [] })
          select(batch[0].id)
          review(false)
        }
        if (target !== '立場') {
          tierDraft.change({})
          tierDraft.select(undefined)
          tierDraft.record([])
          tierDraft.skip(new Set())
        }
        if (tier || target !== '立場') tierDraft.announce(tier ? '已清除' + target + '草稿' : '')
        dismiss()
      }}
    />
  )
  const privacy = (
    <>
      <p>
        立場已填 {answered.length} 家，略過 {skipped.length} 家。從夯到拉已評 {Object.keys(ranking).length}{' '}
        家。草稿只留在本頁，不自動上傳。重整或關閉就會清除。
      </p>
      {(draftCard || tierDraft.friend) && (
        <p>
          續填中的朋友卡只留在本頁，清除對應的草稿時會一起移除。
          {(draftCard?.cross || tierDraft.friend?.cross) && '跨玩法比對的卡，清除任一份草稿都會移除。'}
        </p>
      )}
      <p>
        {production
          ? '兩種圖卡預設匿名，可自行署名。本輪完成後可切換累計圖卡，立場圖卡還能逐家挑選。'
          : '立場圖卡預設匿名，可挑選媒體。評價圖卡匿名，包含全部已評媒體。'}
        邀請連結不含答案和署名。
      </p>
      {production && <LiveAccount />}
      {location.protocol === 'https:' && <p>已自願提交的觀察或評價須另外撤回。</p>}
    </>
  )

  const scaleCard = (round?: string[]) => (
    <ScaleShare
      round={round}
      changeScope={(next) => {
        // Choosing the whole round explicitly replaces any narrower list.
        if (next === 'round') setScope(undefined)
        setPosterScope(next)
      }}
      previewOnly={tier}
      initialCard={tier ? undefined : draftCard?.text}
      onCross={setCross}
      ranking={ranking}
      tierSkipped={tierDraft.skipped}
      reply={answerFriend}
      startComparing={panel === 'friends'}
      remaining={!tier && seenAll ? (revisit ? roundSkipped.length : 0) : undefined}
      previousPool={scope?.pool}
      cleared={scope?.cleared}
      selection={posterSelection}
      retain={(ids, previous, action) => {
        if (roundIds) setPosterScope('custom')
        // Toggling a shortcut acknowledges only its own group.
        // Reopening the preview must still offer the other group.
        if (scope && Array.isArray(action)) {
          const cleared = new Set(scope.cleared)
          const pool = new Set(scope.pool)
          for (const key of action) {
            pool.add(key)
            cleared.delete(key)
          }
          setScope({ ids, previous, pool, cleared })
          return
        }
        // An immediate recheck from automatic mode also sends auto.
        // An explicit subset stays fixed even when it covers all answers.
        if (
          action === 'auto' ||
          (action === 'restore' && scope?.restoreAuto && ids.length === answered.length)
        ) {
          setScope(undefined)
        } else {
          setScope({
            ids,
            previous,
            restoreAuto: !scope && !ids.length,
            pool: new Set(answered.map((m) => m.id)),
          })
        }
      }}
      previous={scope?.previous ?? []}
      ratings={answers}
      period={period}
      close={() => {
        if (!seenAll) return close()
        holdCard(undefined)
        open('list')
      }}
      full={full}
      setFull={setFull}
      format={format}
      setFormat={setFormat}
      logos={logos}
      setLogos={setLogos}
      theme={theme}
      setTheme={setTheme}
    />
  )
  // Keep the comparison and its scroll position mounted when a pasted
  // card is from the other game. Reuse that game's own export controls.
  const otherPoster = !cross ? undefined : (tier ? answered.length : Object.keys(ranking).length) ? (
    <button type="button" className="pl-link sp-back-card" onClick={() => viewOther(true)}>
      {tier ? '看立場圖' : '看評價圖'}
    </button>
  ) : null
  const otherSheet = showOther && (
    <Sheet
      backToCompare
      close={() => viewOther(false)}
      onCancel={() => {
        sheetTap.current = undefined
      }}
      title={tier ? titles.result : '我的媒體評價'}
    >
      {tier ? scaleCard() : <TierPreview ratings={ranking} batch={production ? batch : undefined} />}
    </Sheet>
  )
  if (home)
    return (
      <LiveHome
        key={invitation}
        initialTier={fromTierHome}
        answers={answers}
        period={period}
        ratings={ranking}
        friends={(toTier, ids) => {
          rememberTierHome(toTier)
          startRound(toTier, undefined, ids)
          open('friends')
        }}
        roundIds={roundIds}
        roundComplete={fromTierHome ? tierComplete : seenAll}
        otherRoundComplete={fromTierHome ? seenAll : tierComplete}
        start={(toTier, key, ids) => {
          rememberTierHome(toTier)
          startRound(toTier, key, ids)
        }}
      />
    )
  if (tier)
    return (
      <>
        {clearedNotice}
        <TierList
          draftHint={draftHint}
          onCross={setCross}
          otherPoster={otherPoster}
          privacy={(dismiss) => (
            <>
              <p>
                評整家媒體，和政治立場分開。由上到下，從夯到拉完了。點等級或拖放 Logo，點已評媒體可改評。用 1
                到 5 或上下鍵預選，按 Enter 確認，Esc 取消。
              </p>
              {production && <TierCommunity manage ratings={ranking} />}
              {privacy}
              {sources}
              {clearDrafts(dismiss)}
            </>
          )}
          answers={answers}
          draft={tierDraft}
          selection={posterSelection}
          reply={answerFriend}
          ratings={ranking}
          period={period}
          round={
            production
              ? {
                  batch,
                  include,
                  onCompareEntry: panel === 'friends' ? () => open(undefined) : undefined,
                  nextCount: upcoming.length,
                  more: () => startRound(true, undefined, upcoming),
                  scale: () => {
                    rememberTierHome(false)
                    changeTier(false)
                  },
                }
              : undefined
          }
          close={production ? dashboard : () => changeTier(false)}
        />
        {otherSheet}
      </>
    )
  const compactBoard = mode === 1 && !desktop
  return (
    <main
      data-live={production || undefined}
      data-paired={paired && showSide === 'news'}
      className="play"
      data-mode={mode}
      onClickCapture={guardReturn}
      onPointerDownCapture={guardReturn}
    >
      {clearedNotice}
      <header className={production && mode === 0 ? 'pl-row pl-top round-nav' : 'pl-row pl-top'}>
        {production ? (
          <button className="dh-back" aria-label="回首頁看統計" onClick={dashboard}>
            {mode === 0 && <ArrowLeft size={16} aria-hidden />}
            <Wordmark />
          </button>
        ) : (
          <Wordmark />
        )}
        {mode === 1 && (
          <>
            <button className="pl-link sb-back" onClick={finishBoard}>
              <ArrowLeft size={16} aria-hidden />
              {production && seenAll ? '完成' : '單張'}
            </button>
            {picker}
          </>
        )}
        {!compactBoard && (
          <button className="pl-link pl-tier" title="切換到從夯到拉" onClick={() => changeTier(true)}>
            {production ? (
              <ArrowLeftRight size={17} aria-hidden />
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <rect fill="#ff765b" width="16" height="4" rx="1" />
                <rect fill="#fcaf38" y="6" width="12" height="4" rx="1" />
                <rect fill="#41abf5" y="12" width="8" height="4" rx="1" />
              </svg>
            )}
            從夯到拉
          </button>
        )}
        {!compactBoard && (
          <button
            className="pl-link pl-compare"
            aria-label={draftCard ? '繼續比對' : '和朋友比'}
            data-resume={!!draftCard}
            onClick={() => open('friends')}
          >
            <UsersRound size={17} aria-hidden />
            <span>{draftCard ? '繼續比對' : '和朋友比'}</span>
          </button>
        )}
        <button
          className={compactBoard ? 'pl-icon' : 'pl-icon pl-link pl-privacy'}
          onClick={() => open('help')}
          aria-label={
            production ? '隱私與說明，玩法、資料來源與草稿管理' : '匿名與說明，玩法、資料來源與草稿管理'
          }
        >
          {compactBoard ? (
            <CircleHelp size={21} aria-hidden />
          ) : (
            <>
              {production ? <CircleHelp size={18} aria-hidden /> : <LockKeyhole size={16} aria-hidden />}
              <span>
                <span>{production ? '隱私與' : '匿名與'}</span>說明
              </span>
            </>
          )}
        </button>
      </header>
      {mode === 1 && (
        <div className="pl-intro">
          <h1>各家媒體偏哪邊？</h1>
        </div>
      )}
      {recap && (
        <section className="round-end">
          <div className="round-title">
            <h1 tabIndex={-1}>{allRounds ? '累計立場' : '本輪完成'}</h1>
            <span>
              已評 {allRounds ? answered.length : roundAnswered.length} 家
              {!allRounds && roundSkipped.length
                ? '，略過 ' + roundSkipped.length + ' 家'
                : ' · 重整會清除草稿'}
            </span>
          </div>
          {roundAnswered.length > 0 && scaleCard(roundIds)}
          <div className="round-tools">
            {roundAnswered.length > 0 && <ScalePublic answers={answers} period={period} />}
          </div>
          <div className="round-review">
            <details className="round-edits" open={!roundAnswered.length || undefined}>
              <summary>
                <Pencil size={16} aria-hidden /> {allRounds ? '修改累計答案' : '修改本輪答案'}
              </summary>
              {recent && editList.some((m) => m.id === recent) && (
                <button className="pl-link" onClick={undo} aria-label={'撤銷，' + get(recent).name}>
                  <Undo2 size={16} aria-hidden /> 撤銷
                </button>
              )}
              <div
                className="round-list"
                role="group"
                aria-label={allRounds ? '累計媒體，點選改答' : '本輪媒體，點選改答'}
              >
                {editList.map((m) => (
                  <button className="pl-pick" key={m.id} onClick={() => jumpToMedia(m.id, allRounds)}>
                    <Logo media={m} size={32} />
                    <b>{m.name}</b>
                    <small data-grade={answers[m.id]}>{describe(answers[m.id])}</small>
                    <Pencil size={15} aria-hidden />
                  </button>
                ))}
              </div>
            </details>
            <div className="round-actions">
              {upcoming.length > 0 && (
                <button className="pl-btn round-next" onClick={() => startRound(false, undefined, upcoming)}>
                  再玩 {upcoming.length} 家
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      {!recap && (
        <Board
          draftHint={draftHint}
          key={mode === 0 ? jumpId : 'board'}
          clear={undoRemovesAnswer ? undefined : () => rate(id, undefined)}
          correction={reverted?.status}
          removesFromCard={selection?.includes(id)}
          editingSkip={editing && !!pending && answers[id] === 'skip'}
          picker={picker}
          period={period}
          jumpId={jumpId}
          media={revisingEarlier ? editList : batch}
          ratings={answers}
          current={get(id)}
          select={selectOnBoard}
          rate={rate}
          next={next}
          side={paired ? showSide === 'news' : undefined}
          news={
            paired
              ? () => {
                  if (showSide === 'news' && !production)
                    document.querySelector('.pl-rail .pl-news')?.scrollTo(0, 0)
                  else toggleSide(showSide === 'news' ? 'round' : 'news')
                }
              : read
          }
        />
      )}
      {!recap && (
        <div className="pl-dock" data-empty={!editing && !feedback && first && mode !== 0}>
          <span className="pl-sr" role="status" aria-atomic="true">
            {feedback && lastLabel ? lastLabel.name + '，' + lastLabel.status : ''}
          </span>
          {production && mode === 0 && !editing && !reviewing ? (
            <div className="round-tray" data-wide={paired}>
              <button
                className="pl-link"
                onClick={undo}
                disabled={!history.length}
                aria-label={recent ? '撤銷，' + get(recent).name + '，' + describe(answers[recent]) : '撤銷'}
              >
                <Undo2 size={18} aria-hidden />
                撤銷
              </button>
              {!paired && (
                <div className="round-strip" role="group" aria-label="這一輪的媒體">
                  {batch.map((m) => (
                    <button
                      key={m.id}
                      aria-current={m.id === id ? 'step' : undefined}
                      data-grade={answers[m.id]}
                      onClick={() => jumpToMedia(m.id)}
                      aria-label={m.name + '，' + describe(answers[m.id])}
                    >
                      <Logo media={m} size={28} />
                    </button>
                  ))}
                </div>
              )}
              <button
                className="pl-link"
                disabled={!roundAnswered.length}
                onClick={() => open('result')}
                aria-label="預覽圖卡"
              >
                <GalleryHorizontalEnd size={18} aria-hidden />
                圖卡
              </button>
            </div>
          ) : (
            <>
              {first && mode === 0 && !editing && !feedback && !production && (
                <button className="pl-link pl-preview" onClick={() => open('preview')}>
                  <span className="pl-poster-icon" aria-hidden />
                  預覽分享圖卡 <ArrowRight size={17} aria-hidden />
                </button>
              )}
              {production && reviewing && seenAll && mode === 0 && (
                <button className="pl-back" onClick={() => review(false)}>
                  回本輪
                </button>
              )}
              {editing && pending && (
                <button
                  className="pl-back"
                  aria-description={reverted ? '回到未填的' + get(pending).name : undefined}
                  onClick={() => {
                    review(false)
                    select(pending)
                    remember(undefined)
                    setReverted(undefined)
                  }}
                >
                  {answers[id] === 'skip' ? (
                    '返回'
                  ) : reverted ? (
                    <>
                      繼續填 <ArrowRight size={15} aria-hidden />
                    </>
                  ) : (
                    '保留原答'
                  )}
                </button>
              )}
              {(!editing || feedback || !pending) && (
                <div>
                  {feedback && (
                    <div
                      className="pl-feedback"
                      data-point={recent && !reverted ? answers[recent] : undefined}
                      key={history.length}
                    >
                      {!editing &&
                        !(production && reviewing && seenAll) &&
                        (editLast ? (
                          <button
                            className="pl-edit"
                            aria-label={
                              '改答' +
                              (shortNames[lastLabel!.name] ?? lastLabel!.name) +
                              '，' +
                              lastLabel!.status
                            }
                            aria-description={shortNames[lastLabel!.name] ? lastLabel!.name : undefined}
                            onClick={() => {
                              include(recent)
                              remember(id)
                              select(recent)
                            }}
                          >
                            {lastContent}
                            <Pencil size={14} aria-hidden />
                          </button>
                        ) : (
                          <div>{lastContent}</div>
                        ))}
                      {history.length > 0 && (
                        <button
                          className="pl-link"
                          onClick={undo}
                          aria-label={
                            recent
                              ? undoLabel +
                                '，' +
                                get(recent).name +
                                '，' +
                                (answers[recent] === undefined ? '清除' : describe(answers[recent]))
                              : undefined
                          }
                        >
                          <Undo2 size={16} />
                          {undoLabel}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              {first && feedback && !editing && !production && (
                <button className="pl-btn pl-example" onClick={() => open('preview')}>
                  <span className="pl-poster-icon" aria-hidden /> 預覽分享圖卡
                </button>
              )}
              {!first && (
                <button className="pl-btn pl-main" onClick={() => open('result')}>
                  {fan.size ? (
                    <span className="pl-fan" aria-hidden>
                      {[...fan].reverse().map((key) => (
                        <span key={key} data-grade={answers[key]}>
                          <Logo media={get(key)} size={26} />
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="pl-poster-icon" aria-hidden />
                  )}{' '}
                  {chosen ? '預覽圖卡' : '選擇分享範圍'}
                  {chosen > 0 && !fixedAll && (
                    <span aria-hidden>
                      {chosen}
                      {chosen !== answered.length && '/' + answered.length}
                    </span>
                  )}
                  {!panel && (excluded || fixedAll || freshCount > 0) && (
                    <small key={displayed} className="pl-share-note" aria-live="polite">
                      {fixedAll
                        ? '已固定 ' + chosen + ' 家'
                        : editing
                          ? '這家未加入圖卡'
                          : freshCount > 1 || (!excluded && freshCount)
                            ? freshCount + ' 家新答未加入'
                            : '上筆未加入圖卡'}
                    </small>
                  )}
                  <span className="pl-sr">
                    {!fixedAll && '，已選 ' + chosen + ' 家'}，共填 {answered.length} 家
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      )}
      {!recap && paired && showSide === 'round' && (
        <aside className="round-queue" aria-label={revisingEarlier ? '累計媒體' : '這一輪的媒體'}>
          <div className="pl-row">
            <h2>{revisingEarlier ? '累計立場' : '這一輪'}</h2>
            <span>
              {revisingEarlier
                ? answered.length + ' 家'
                : roundAnswered.length + roundSkipped.length + ' / ' + batch.length}
            </span>
          </div>
          {!revisingEarlier && (
            <progress
              aria-label="本輪進度"
              max={batch.length}
              value={roundAnswered.length + roundSkipped.length}
            />
          )}
          <div className="round-list">
            {(revisingEarlier ? editList : batch).map((m) => (
              <button
                className="pl-pick"
                key={m.id}
                onClick={() => jumpToMedia(m.id, revisingEarlier)}
                aria-current={m.id === id ? 'step' : undefined}
              >
                <Logo media={m} size={42} />
                <b>{m.name}</b>
                <small data-grade={answers[m.id]}>
                  {m.id === id && answers[id] === undefined ? '作答中' : describe(answers[m.id])}
                </small>
                {answers[m.id] === undefined ? (
                  <ArrowRight size={16} aria-hidden />
                ) : (
                  <Pencil size={16} aria-hidden />
                )}
              </button>
            ))}
          </div>
          <div className="round-keys">
            <kbd>1</kbd> – <kbd>5</kbd> 預選　<kbd>Enter</kbd> 確認
          </div>
        </aside>
      )}
      {!recap && paired && showSide === 'list' && (
        <aside
          className="pl-directory"
          aria-label="挑媒體"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              toggleSide(production ? 'round' : 'news')
              document.querySelector<HTMLButtonElement>('.slide-actions .pl-progress')?.focus()
            }
          }}
        >
          <List
            batch={production ? batch : undefined}
            answers={answers}
            current={id}
            skippedOnly={false}
            jump={(key) => {
              jumpToMedia(key)
              toggleSide(production ? 'round' : 'news')
            }}
          />
        </aside>
      )}
      {!recap && paired && showSide === 'news' && panel !== 'news' && (
        <aside className="pl-rail" aria-label={get(id).name + '的報導'}>
          <Reference
            key={id}
            item={get(id)}
            period={period}
            close={() => toggleSide(production ? 'round' : 'list')}
            inline
          />
        </aside>
      )}
      {panel && (
        <Sheet
          key={panel}
          onCancel={() => {
            // A keyboard dismissal cannot send another tap through the sheet.
            // Escape may have targeted body if the previous control unmounted.
            sheetTap.current = undefined
          }}
          canPreview={!!answered.length}
          otherPoster={otherPoster}
          startComparing={panel === 'friends'}
          complete={seenAll}
          resume={
            (panel === 'result' || panel === 'friends') && (!seenAll || localComparison)
              ? continueWriting
              : undefined
          }
          hasDraftCard={!!draftCard}
          close={close}
          title={panel === 'news' ? item.name + ' · ' + titles[panel] : titles[panel]}
        >
          {!production &&
            panel === 'ai' &&
            (round !== undefined && rounds[round] ? (
              <AiRoundPanel
                key={rounds[round].version}
                more={
                  rounds.some((r, i) => i !== round && r.expiresAt > Date.now())
                    ? () => {
                        pickRound(undefined)
                        requestAnimationFrame(() => document.getElementById(`ai-topic-${round}`)?.focus())
                      }
                    : undefined
                }
                round={rounds[round]}
                close={close}
                jump={(key) => {
                  remember(undefined)
                  select(key)
                  locate((n) => n + 1)
                  setReverted(undefined)
                  close()
                  window.scrollTo(0, 0)
                }}
              />
            ) : (
              <>
                <h2>同一件事，你讀到什麼？</h2>
                <p>
                  AI
                  讀了新文易數收錄的全文。先看原文摘句答兩題，再比較同一篇只看標題和讀完全文的差別。判讀待人工覆核，不計入媒體作答。
                </p>
                {!rounds.some((r) => r.expiresAt > Date.now()) && (
                  <p role="status">目前沒有可試玩的題組。你仍可回到媒體作答。</p>
                )}
                {rounds.map(
                  (r, i) =>
                    r.expiresAt > Date.now() && (
                      <button
                        className="pl-pick pl-challenge"
                        id={`ai-topic-${i}`}
                        key={r.version}
                        onClick={() => {
                          pickRound(i)
                          document.querySelector('dialog')?.scrollTo(0, 0)
                        }}
                      >
                        <div>
                          <b>{r.topic}</b>
                          <div className="pl-outlets">
                            {r.sources.map((s) => (
                              <Logo key={s.medium} media={get(s.medium)} size={24} />
                            ))}
                            <small>{r.sources.length} 家</small>
                          </div>
                        </div>
                        <ArrowRight size={18} />
                      </button>
                    ),
                )}
                <button className="pl-link" onClick={close}>
                  回到媒體作答
                </button>
              </>
            ))}
          {panel === 'news' && (
            <Reference
              item={item}
              current={answers[subject]}
              answer={(point) => {
                close()
                rate(subject, point)
                if (mode === 1) selectOnBoard(subject)
                else next(subject, point)
              }}
              period={period}
              close={close}
              skip={
                mode === 0 && answers[subject] === undefined
                  ? () => {
                      close()
                      rate(subject, 'skip')
                      next(subject, 'skip')
                    }
                  : undefined
              }
            />
          )}
          {panel === 'list' && (
            <List
              batch={production ? batch : undefined}
              answers={answers}
              skippedOnly={revisit}
              jump={jumpToMedia}
            />
          )}
          {panel === 'preview' && (
            <div className="pl-sample">
              <canvas
                role="img"
                aria-label="空白圖卡，五段媒體光譜和網站、YouTube 流量占比"
                ref={(el) => {
                  if (!el) return
                  try {
                    scalePoster(el, spectrum([]), new Map(), new Set(), { sample: true, theme })
                  } catch {
                    el.hidden = true
                  }
                }}
              />
              <p>選幾家都能分享。兩側是所選媒體的流量占比估算。</p>
              <button
                className="pl-btn pl-main"
                onClick={() => {
                  // Starting from the sample is a jump to the displayed outlet.
                  // Keyboard focus should follow it, not reopen the sample.
                  locate((n) => n + 1)
                  close()
                }}
              >
                從{get(id).name}開始 <ArrowRight size={18} />
              </button>
            </div>
          )}
          {(panel === 'result' || panel === 'friends') && scaleCard()}
          {panel === 'help' && (
            <>
              <nav className="pl-other-modes" aria-label="切換作答方式">
                <button
                  className="pl-link"
                  onClick={() => {
                    remember(undefined)
                    if (mode === 1) finishBoard()
                    else {
                      switchTo(1)
                      close()
                    }
                  }}
                >
                  <OtherMode size={17} aria-hidden />
                  {mode ? '單張滑卡' : '整排拖放'}
                </button>
                {mode === 1 && (
                  <button
                    className="pl-link"
                    onClick={() => {
                      close()
                      changeTier(true)
                    }}
                  >
                    <Layers size={17} aria-hidden /> 從夯到拉
                  </button>
                )}
                {mode === 1 && (
                  <button className="pl-link" onClick={() => open('friends')}>
                    <UsersRound size={17} aria-hidden /> {draftCard ? '繼續比對' : '和朋友比'}
                  </button>
                )}
                {!production && (
                  <button className="pl-link pl-ai" onClick={() => open('ai')}>
                    <Sparkles size={16} />
                    試玩 AI 加題
                  </button>
                )}
              </nav>
              <p>依近期政治報導的印象作答。「多方並陳」指呈現不同立場。不熟悉可略過。</p>
              <p>
                左右滑動或點選，拉回取消。「挑媒體」可改答。左右鍵或數字 1 到 5 預選，Enter 確認，Esc
                取消。整排拖動 Logo 或用方向鍵直接作答，和單張共用答案。
              </p>
              {production && <ScalePublic manage answers={answers} period={period} />}
              {privacy}
              {clearDrafts(close)}
              {sources}
            </>
          )}
        </Sheet>
      )}
      {otherSheet}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(media.length ? <Play /> : <MissingDeck />)
