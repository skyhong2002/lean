import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Copy, Pencil, X } from 'lucide-react'
import { useSheetBack } from './useSheetBack'
import { Reference, ReportMark } from './Reference'
import { Logo, bundle, media } from './Logo'
import { readCard, scaleText, tierText, replyHint, undatedPeriod } from './friendCard'
import { labels, outletScope, type Point, type Ratings } from './scale'
import { paleMarks } from './scalePoster'
import { tierColors, tierLabels } from './tierPoster'

export type Drafts = {
  onCross?: (other: boolean) => void
  period: string
  ratings: Record<string, number>
  tierSkipped: ReadonlySet<string>
  answers: Ratings
  selection?: string[]
  reply: (key: string, tier: boolean, value: Point) => () => void
}

// Always apply the poster's publication choices to outgoing stance cards,
// including replies made from the tier table.
export function shareRows(answers: Ratings, selection?: string[]) {
  const answered = media.flatMap(({ id, name }) => {
    const point = answers[id]
    return typeof point === 'number' ? [{ id, name, point }] : []
  })
  const rows = answered.filter((r) => !selection || selection.includes(r.id))
  const rank = (id: string) => {
    const index = bundle.ranked.indexOf(id)
    return index < 0 ? bundle.ranked.length : index
  }
  rows.sort((a, b) => rank(a.id) - rank(b.id))
  return { answered, rows }
}

// D keeps friend exchanges in the tab. Public submissions are separate and opt-in.
export const localComparison = import.meta.env.MODE === 'production-play' || !/^https?:$/.test(location.protocol) || !window.isSecureContext

// Only the rebuilt card or a validation message may enter local state.
function parsePaste(text: string, period: string) {
  const card = readCard(text, period, media)
  if (!card.rows) return card
  const body = card.tier ? tierText(card.rows) : scaleText(card.rows, card.otherPeriod ?? period)
  return { tier: card.tier, text: body + '\n' + replyHint(location, card.tier) }
}

// The opener owns the resume button, but clearing either related draft
// must forget the card.
export function resumeCard(text: string, period: string, fromTier: boolean) {
  const card = parsePaste(text, period)
  if ('error' in card) return
  const cross = card.tier !== fromTier
  if (cross && !localComparison) return
  return { cross, text: card.text }
}

export function outsideSheet(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { top, bottom, left, right } = event.currentTarget.getBoundingClientRect()
  return event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right
}

export function openComparison(sheet: HTMLDialogElement) {
  return !!sheet.querySelector('.sp-friends[open] .friend-score[data-invalid=false]')
}

// The native toggle fires before the inactive comparison restores its card.
export function hasComparison(section: HTMLDetailsElement) {
  return !!section.querySelector('.friend-score[data-invalid=false], .friend-cancel')
}

export function cancelCardSwap(sheet: HTMLDialogElement | null) {
  const cancel = sheet?.querySelector<HTMLButtonElement>('.friend-cancel')
  cancel?.click()
  return !!cancel
}

export const comparePrivacy = '關閉清除朋友卡，保留補答'

// Keep the safe action at the right edge where the empty sheet's X was.
export function FriendClose({ close, fold }: { close: () => void; fold?: () => void }) {
  const [confirm, ask] = useState(false)
  return (
    <>
      <button
        type="button"
        className="friend-close"
        data-confirm={confirm}
        onBlur={() => ask(false)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.repeat) event.preventDefault()
          if (confirm && event.key === 'Escape') {
            event.preventDefault()
            ask(false)
          }
        }}
        onClick={(event) => {
          const sheet = event.currentTarget.closest('dialog')
          if (!sheet || cancelCardSwap(sheet)) return
          if (!openComparison(sheet) || confirm) return close()
          // Some touch browsers don't focus buttons on tap. Blur must
          // disarm the confirmation before the reader changes cards.
          event.currentTarget.focus({ preventScroll: true })
          ask(true)
        }}
      >
        <span className="friend-discard">
          {confirm ? '確認清除' : '清除朋友卡'}
          <span className="pl-sr">{confirm && '朋友卡'}並關閉，保留我的答案</span>
        </span>
        <span className="friend-dismiss">
          <X size={20} aria-hidden />
          <span className="pl-sr">關閉</span>
        </span>
      </button>
      {fold && (
        <button
          type="button"
          className="pl-link friend-fold"
          aria-description="收起比對，只在本頁保留朋友卡"
          onClick={(event) => {
            if (!cancelCardSwap(event.currentTarget.closest('dialog'))) fold()
          }}
        >
          收起
        </button>
      )}
    </>
  )
}

// A mounted comparison keeps both the paste and the table's reading position.
export function CompareReturn() {
  const back = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = back.current
    if (document.activeElement?.matches('.sp-friends summary') || document.activeElement === document.body)
      button?.focus({ preventScroll: true })
  }, [])
  return (
    <button
      type="button"
      ref={back}
      className="pl-link sp-back-card sp-back-compare"
      onClick={(event) => {
        const sheet = event.currentTarget.closest('dialog')
        const friends = sheet?.querySelector<HTMLDetailsElement>('.sp-friends')
        if (friends) friends.open = true
      }}
    >
      <ArrowLeft size={16} aria-hidden />
      回比對
    </button>
  )
}

export function PosterReturn({ seen = true }: { seen?: boolean }) {
  return (
    <button
      type="button"
      className="pl-link sp-back-card"
      onClick={(event) => {
        const sheet = event.currentTarget.closest('dialog')
        const friends = sheet?.querySelector<HTMLDetailsElement>('.sp-friends')
        if (!sheet || !friends) return
        if (friends.querySelector('.friend-result table')) friends.dataset.scroll = String(sheet.scrollTop)
        friends.open = false
        sheet.scrollTop = 0
        friends.querySelector('summary')?.focus({ preventScroll: true })
      }}
    >
      {seen && <ArrowLeft size={16} aria-hidden />}
      {seen ? '回圖卡' : '看圖卡'}
      {!seen && <ArrowRight size={16} aria-hidden />}
    </button>
  )
}

function canShareText(card: string) {
  if (!localComparison || typeof navigator.share !== 'function') return false
  try {
    // Web Share Level 1 supports plain text without a canShare probe.
    return !navigator.canShare || navigator.canShare({ text: card })
  } catch {
    return false
  }
}

type ReplyCard = { card: string; kind: string; count: number }

function OwnCard({ reply, alternative }: { reply: ReplyCard; alternative?: ReplyCard }) {
  const [switched, switchCard] = useState(false)
  const { card, kind, count } = switched && alternative ? alternative : reply
  const next = alternative && (switched ? reply : alternative)
  const [manual, show] = useState(false)
  const [status, message] = useState('')
  const preview = useRef<HTMLDivElement>(null)
  const returnScroll = useRef<number | undefined>(undefined)
  const revision = useRef(0)
  // A late clipboard or share result belongs to the card that was sent.
  useLayoutEffect(() => {
    revision.current++
    show(false)
    message('')
  }, [card])
  function toggleManual(open: boolean) {
    if (open && !manual) returnScroll.current = preview.current?.closest('dialog')?.scrollTop
    show(open)
  }
  useLayoutEffect(() => {
    const sheet = preview.current?.closest('dialog')
    if (manual) preview.current?.scrollIntoView({ block: 'start' })
    else if (sheet && returnScroll.current !== undefined) {
      sheet.scrollTop = returnScroll.current
      returnScroll.current = undefined
    }
  }, [manual])
  async function copy() {
    const sent = revision.current
    try {
      await navigator.clipboard.writeText(card)
      if (sent !== revision.current) return
      show(false)
      message('已複製' + kind)
    } catch {
      if (sent !== revision.current) return
      toggleManual(true)
      message('請手動複製下方' + kind)
    }
  }
  const copied = status.startsWith('已複製')
  const reminder = copied && location.protocol === 'file:' ? '朋友需用同一版試玩檔' : ''
  async function share() {
    const sent = revision.current
    try {
      await navigator.share({ text: card })
      if (sent === revision.current && !copied) message('')
    } catch (error) {
      if (sent !== revision.current) return
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return
      toggleManual(true)
      message('無法分享，請手動複製。')
    }
  }
  return (
    <>
      <div className="pl-row friend-send">
        {next && (
          <button
            type="button"
            className="pl-link friend-switch"
            aria-label={'改用' + next.kind}
            onClick={() => switchCard(!switched)}
          >
            改用<span>{next.kind}</span>
          </button>
        )}
        <button type="button" className="pl-btn friend-copy" onClick={copy}>
          <Copy size={16} aria-hidden />
          <span>
            {copied ? status : '複製' + kind} · {count} 家
            {reminder && <small className="friend-local">{reminder}</small>}
          </span>
        </button>
        {canShareText(card) && (
          <button
            type="button"
            className="pl-link friend-share"
            aria-label={'分享我的' + kind}
            onClick={share}
          >
            分享<span>{kind}</span>
          </button>
        )}
        <button
          type="button"
          className="pl-link sp-manual"
          aria-expanded={manual}
          aria-controls="sp-copy"
          onClick={() => {
            message('')
            toggleManual(!manual)
          }}
        >
          {manual ? '收合' : '查看'}
        </button>
      </div>
      <small role="status" className={copied ? 'pl-sr' : undefined}>
        {status} {reminder}
      </small>
      <div ref={preview} className="friend-outgoing" hidden={!manual}>
        <label htmlFor="sp-copy">我的{kind} · 不含署名</label>
        <textarea
          id="sp-copy"
          readOnly
          rows={Math.min(card.split('\n').length + 2, 12)}
          value={card}
          onFocus={(e) => e.target.select()}
        />
      </div>
    </>
  )
}

// Leave one row of overlap, accounting for the sticky title, columns and reply keys.
function pageAnswers(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  const box = e.currentTarget
  const sheet = box.closest('dialog')
  if (e.key === 'Tab' && e.target === box && sheet) {
    // The first Tab from the result should reach an answer on short
    // and long cards alike. Shift+Tab from that row can reach reset.
    const top = box.querySelector('thead')?.getBoundingClientRect().bottom
    const summary = box.querySelector('.friend-breakdown')?.getBoundingClientRect()
    const bottom = summary?.height ? summary.top : sheet.getBoundingClientRect().bottom
    const next =
      box.querySelector<HTMLElement>('.friend-read') ??
      [...box.querySelectorAll<HTMLElement>('.friend-edit')].find((button) => {
        const rect = button.getBoundingClientRect()
        return top !== undefined && rect.top >= top && rect.bottom <= bottom
      })
    if (next) {
      e.preventDefault()
      next.focus({ preventScroll: true })
    }
    return
  }
  // Keep Home/End in the table. The answer keys use them for the
  // extremes of the scale and own their own keyboard navigation.
  if (sheet && (e.key === 'End' || e.key === 'Home') && box.querySelector('tbody')) {
    e.preventDefault()
    box.focus({ preventScroll: true })
    sheet.scrollTop = e.key === 'End' ? sheet.scrollHeight : 0
    return
  }
  const space = e.key === ' ' && e.target === box
  if (!space && e.key !== 'PageUp' && e.key !== 'PageDown') return
  if (!sheet || !box.querySelector('tbody tr')) return
  e.preventDefault()
  scrollAnswers(box, sheet, e.key === 'PageUp' ? -1 : 1)
}

function scrollAnswers(box: HTMLDivElement, sheet: HTMLDialogElement, direction: 1 | -1) {
  const rows = box.querySelectorAll('tbody tr')
  const send = sheet.querySelector('.friend-send')
  const copyHeight =
    send && getComputedStyle(send).position === 'sticky' ? send.getBoundingClientRect().height : 0
  const reserved = ['.pl-head', '.friend-result thead', '.friend-first, .friend-breakdown'].reduce(
    (sum, selector) => sum + (sheet.querySelector(selector)?.getBoundingClientRect().height ?? 0),
    copyHeight,
  )
  const tallest = Math.max(...Array.from(rows, (row) => row.getBoundingClientRect().height))
  const step = sheet.clientHeight - reserved - tallest - 18
  // Reading the table takes the keyboard out of reply/reset controls.
  // A subsequent Space must scroll, even if a button is now off screen.
  box.focus({ preventScroll: true })
  sheet.scrollTop += direction * Math.max(step, tallest)
}

// Each callback restores the main draft (including its history) just before
// this reply. Only unwind them in reverse order within the same pasted card.
type Reply = { id: string; position: number; undo: () => void; edited: boolean; previous?: Reply }

export function FriendResults({
  mode,
  onCross,
  ratings,
  tierSkipped,
  answers,
  period,
  selection,
  reply,
  children,
  active = true,
  initialCard = '',
}: Drafts & { active?: boolean; initialCard?: string; mode: 'scale' | 'tier'; children?: React.ReactNode }) {
  const [card, paste] = useState(initialCard)
  const [replacing, setReplacing] = useState(false)
  const text = replacing ? '' : card
  const [{ pasteError, unrelated }, setIssue] = useState({ pasteError: '', unrelated: false })
  function setPasteError(message: string, unrelated = false) {
    setIssue({ pasteError: message, unrelated })
  }
  const [manualPaste, setManualPaste] = useState(false)
  const [index, choose] = useState(0)
  const [edit, setEdit] = useState<string>()
  const [last, setLast] = useState<Reply>()
  const recent = last?.id
  const [paused, pause] = useState(false)
  const answeredAt = useRef(-Infinity)
  const released = useRef<{ x: number; y: number; time: number } | undefined>(undefined)
  const cycling = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const origin = useRef<HTMLButtonElement | null>(null)
  const [order, keepOrder] = useState<string[]>()
  const { tier, rows, error, otherPeriod } = readCard(text, period, media)
  function changeCard(next = '') {
    choose(0)
    pause(false)
    setLast(undefined)
    setEdit(undefined)
    keepOrder(undefined)
    origin.current = null
    answeredAt.current = -Infinity
    released.current = undefined
    paste(next)
    setReplacing(false)
    setPasteError('')
  }
  function cancelSwap() {
    setReplacing(false)
    setPasteError('')
  }
  function clearInput() {
    if (!localComparison) return changeCard()
    if (input.current) input.current.value = ''
    setPasteError('')
  }
  // Keep a valid comparison on return to the poster, discard unrelated pasted text.
  useLayoutEffect(() => {
    // Native details opens synchronously, before React receives its toggle.
    if (active || rows || input.current?.closest('details[open]')) return
    if (replacing) cancelSwap()
    else if (input.current?.value || pasteError) clearInput()
  }, [active, text, pasteError, rows, replacing])
  const isTier = mode === 'tier'
  const cross = !!rows && tier !== isTier
  useLayoutEffect(() => {
    onCross?.(cross)
    return () => onCross?.(false)
  }, [cross, onCross])
  // Never reveal a friend's choice until the reader has made their own.
  const skipped = (key: string) => (tier ? tierSkipped.has(key) : answers[key] === 'skip')
  const missing =
    rows
      ?.filter((r) => typeof (tier ? ratings : answers)[r.id] !== 'number')
      .sort((a, b) => Number(skipped(a.id)) - Number(skipped(b.id))) ?? []
  const editing = edit ? rows?.find((r) => r.id === edit) : undefined
  const pending = editing ?? (paused ? undefined : (missing[index] ?? missing[0]))
  const original = editing && (tier ? ratings[editing.id] : answers[editing.id])
  const outlet = pending && media.find((m) => m.id === pending.id)
  const pendingMark = pending && missing.length > 0 && bundle.rows.find((r) => r.id === pending.id)?.wordmark
  const [reading, read] = useState(false)
  const report = useRef<HTMLDialogElement>(null)
  const reportOrigin = useRef<string | undefined>(undefined)
  const exploring = reading && !!outlet
  useSheetBack(exploring || replacing, replacing ? cancelSwap : () => read(false))
  useLayoutEffect(() => {
    const dialog = report.current
    if (exploring && dialog) {
      reportOrigin.current = outlet?.id
      dialog.showModal()
      return () => dialog.close()
    }
    // Removing the portal may leave focus on the document. On a plain
    // return keep the reader on their opener, never on a new answer.
    if (reportOrigin.current && reportOrigin.current === outlet?.id)
      result.current?.querySelector<HTMLElement>('.friend-read')?.focus({ preventScroll: true })
    reportOrigin.current = undefined
  }, [exploring, outlet?.id])
  function finishEdit() {
    origin.current =
      result.current?.querySelector<HTMLButtonElement>('.friend-edit[aria-pressed=true]') ?? null
    setEdit(undefined)
  }
  function answerPending(point: Point) {
    if (!pending) return
    if (point === original) return finishEdit()
    if (editing) finishEdit()
    // Keep existing comparisons in place when correcting one answer.
    // A newly shared row goes above them, even if it is an exact match.
    const ids = shared.map((r) => r.id)
    keepOrder(editing ? ids : [pending.id, ...ids])
    const undo = reply(pending.id, !!tier, point)
    setLast({ id: pending.id, position: index, undo, edited: !!editing, previous: last })
    if (!editing) choose(0)
  }
  function undoReply() {
    if (!last) return
    // The restored item may have been skipped, or picked with 換一家.
    // Put it back in the same slot in the original blind order.
    if (last.edited) {
      origin.current =
        result.current?.querySelector<HTMLButtonElement>('tr[data-recent=true] .friend-edit') ?? null
    } else keepOrder(order?.filter((key) => key !== last.id))
    last.undo()
    setEdit(undefined)
    if (!last.edited) pause(false)
    choose(last.position)
    setLast(last.previous)
    answeredAt.current = performance.now()
  }
  function answerFromReport(point: number) {
    // The next outlet's reply keys may be under the same fingertip.
    answeredAt.current = performance.now()
    read(false)
    answerPending(point as Point)
  }
  const id = isTier ? 'tp-pasted' : 'sp-pasted'
  useLayoutEffect(() => {
    if (!active) return
    if (!text && !pasteError) {
      // Support immediate paste from a keyboard without summoning a phone
      // keyboard or moving focus past the online community results.
      const field = input.current
      if (field && matchMedia('(pointer: fine)').matches && !field.closest('.tp-dialog')) {
        const frame = requestAnimationFrame(() => {
          const focus = document.activeElement
          if (focus === document.body || focus?.closest('.pl-head, .sp-friends > summary'))
            field.focus({ preventScroll: true })
        })
        return () => cancelAnimationFrame(frame)
      }
      return
    }
    const box = result.current
    const section = box?.closest<HTMLDetailsElement>('.sp-friends')
    const sheet = section?.closest('dialog')
    // Returning from a signed poster can fire toggle after Esc. Don't
    // take focus away from the pending signature confirmation.
    if (sheet?.querySelector('.pl-head .pl-resume[data-confirm=true]')) return
    if (box && section && sheet && section.dataset.scroll !== undefined) {
      const scroll = Number(section.dataset.scroll)
      delete section.dataset.scroll
      box.focus({ preventScroll: true })
      sheet.scrollTop = scroll
      return
    }
    // Return to the same answer after changing, cancelling or undoing it.
    if (origin.current) {
      origin.current.focus({ preventScroll: true })
      origin.current = null
      return
    }
    if (pending && box) {
      if (editing) {
        box.querySelector<HTMLElement>('.rp-answer [aria-pressed=true]')?.focus({ preventScroll: true })
        return
      }
      if (!box.querySelector('.friend-first')?.contains(document.activeElement))
        box.querySelector<HTMLElement>('.rp-answer button')?.focus({ preventScroll: true })
      if (cycling.current) {
        cycling.current = false
        return
      }
      box.scrollIntoView({ block: 'start' })
      const actions = box.querySelector('.rp-answer')
      const dialog = box.closest('dialog')
      if (actions && dialog && actions.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom)
        actions.scrollIntoView({ block: 'nearest' })
    } else {
      // Space after PageDown must not activate an offscreen reset button.
      if (rows) box?.focus({ preventScroll: true })
      box?.scrollIntoView({ block: rows ? 'start' : 'nearest' })
    }
  }, [active, text, ratings, answers, pasteError, pending?.id])
  useLayoutEffect(() => {
    const box = result.current
    const sheet = box?.closest('dialog')
    if (!box || !sheet || !active || !rows) return
    // The last reply can move an edit button or even the backdrop under
    // the same fingertip. Guard the whole sheet for that one burst.
    function afterReply(event: MouseEvent) {
      const tap = released.current
      if (!event.detail || !tap || !(event.target instanceof Element)) return
      if (event.target !== sheet && !event.target.closest('.friend-edit,.friend-undo')) return
      if (event.timeStamp - tap.time < 450 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 28) {
        tap.time = event.timeStamp
        event.preventDefault()
        event.stopPropagation()
      } else released.current = undefined
    }
    function readingTable(e: WheelEvent) {
      if (!e.deltaY || e.ctrlKey || !box?.contains(document.activeElement) || !box.querySelector('tbody'))
        return
      box.focus({ preventScroll: true })
    }
    sheet.addEventListener('wheel', readingTable, { passive: true })
    sheet.addEventListener('click', afterReply, true)
    return () => {
      sheet.removeEventListener('wheel', readingTable)
      sheet.removeEventListener('click', afterReply, true)
    }
  }, [active, text, !!rows])
  const replyingTier = tier ?? isTier
  const ranked = media.filter((m) => m.id in ratings)
  const { rows: selected, answered } = shareRows(answers, selection)
  const body = replyingTier
    ? tierText(ranked.map((m) => ({ name: m.name, point: ratings[m.id] })))
    : scaleText(selected, period)
  const outgoing = body + '\n' + replyHint(location, replyingTier)
  const size = replyingTier ? ranked.length : selected.length
  const invalid = !!(pasteError || text.trim()) && !rows
  const hint = !text && !size && !pasteError
  const tooLong = '文字超過 8,000 字，請只貼一張卡。'
  const touch = localComparison && matchMedia('(pointer: coarse)').matches
  const quickPaste =
    localComparison &&
    active &&
    !rows &&
    !manualPaste &&
    window.isSecureContext &&
    typeof navigator.clipboard?.readText === 'function'
  async function pasteCard(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget
    if (!event.isTrusted || button.disabled) return
    button.disabled = true
    const field = input.current
    // Ignore delayed reads if the user types, clears the field or leaves.
    const initial = field?.value
    let value: string | undefined
    try {
      value = await navigator.clipboard.readText()
    } catch {
      // The native field still works when the browser declines clipboard access.
    } finally {
      button.disabled = false
    }
    if (
      !button.isConnected ||
      !button.closest('dialog[open] .sp-friends[open]') ||
      input.current !== field ||
      field?.value !== initial
    )
      return
    if (value === undefined) {
      setPasteError('')
      setManualPaste(true)
      input.current?.focus()
    } else if (value.length > 8000) setPasteError(tooLong)
    else if (!value.trim()) setPasteError('剪貼簿沒有文字，請複製文字卡。')
    else acceptPaste(value)
  }
  function acceptPaste(value: string) {
    // Only rebuilt cards reach state. Never display unrelated clipboard contents.
    const next = parsePaste(value, period)
    if ('error' in next) {
      // A stray chat line doesn't change the outgoing game. For a broken
      // card or a swap we cannot safely infer which reply the reader wants.
      const stray = value.length <= 140 && !/[\r\n　]|lean|立場卡|評價卡|從夯到拉|五段量尺/i.test(value)
      setPasteError(value.trim() ? next.error : '', stray && !replacing)
    } else changeCard(next.text)
  }
  const alternativeCount = isTier ? ranked.length : selected.length
  const entry = (
    <>
      {!!size && (!pasteError || unrelated) && (!text.trim() || rows) ? (
        <OwnCard
          key={JSON.stringify([text, active])}
          reply={{ card: outgoing, count: size, kind: replyingTier ? '評價卡' : '立場卡' }}
          alternative={
            cross && alternativeCount
              ? {
                  card:
                    (isTier
                      ? tierText(ranked.map((m) => ({ name: m.name, point: ratings[m.id] })))
                      : scaleText(selected, period)) +
                    '\n' +
                    replyHint(location, isTier),
                  count: alternativeCount,
                  kind: isTier ? '評價卡' : '立場卡',
                }
              : undefined
          }
        />
      ) : !replyingTier && !isTier && (!text || (selection !== undefined && !selected.length)) ? (
        children
      ) : null}
      <div hidden={!!rows}>
        {hint && (
          <div className="friend-start">
            {isTier ? '評一家就能複製自己的評價卡' : '填一家就能複製自己的立場卡'}
          </div>
        )}
        <div className={replacing || quickPaste ? 'pl-row friend-input-head' : undefined}>
          <label htmlFor={id}>朋友的文字卡</label>
          {quickPaste && (
            <button
              type="button"
              className="pl-link friend-paste"
              aria-label={pasteError ? '重新貼上剪貼簿內容' : '從剪貼簿貼上'}
              onClick={pasteCard}
            >
              {pasteError ? '重新貼上' : '貼上'}
            </button>
          )}
          {replacing && (
            <button type="button" className="pl-link friend-cancel" onClick={cancelSwap}>
              取消換卡
            </button>
          )}
        </div>
        {manualPaste && !invalid ? (
          <small id={id + '-hint'} className="friend-hint" role="status">
            {touch ? '無法讀取剪貼簿，請長按輸入框貼上文字卡' : '無法讀取剪貼簿，請按 Ctrl+V 或 ⌘V 貼上'}
          </small>
        ) : (
          hint && (
            <small id={id + '-hint'} className="friend-hint">
              請朋友在「和朋友比」複製文字卡給你。圖片無法比對。
            </small>
          )
        )}
        <textarea
          key={localComparison && rows ? 'card' : 'input'}
          id={id}
          ref={input}
          rows={2}
          aria-invalid={invalid}
          aria-describedby={invalid ? id + '-status' : hint || manualPaste ? id + '-hint' : undefined}
          maxLength={8000}
          onPaste={(e) => {
            const field = e.currentTarget
            const pasted = e.clipboardData.getData('text/plain')
            const kept = field.value.length - (field.selectionEnd - field.selectionStart)
            // Check before maxlength can silently truncate a forwarded card.
            if (kept + pasted.length > 8000) {
              e.preventDefault()
              setPasteError(tooLong)
            } else if (!pasted.trim() && e.clipboardData.files?.length) {
              e.preventDefault()
              setPasteError('圖片無法比對。請朋友複製文字卡給你。')
            }
          }}
          value={localComparison && !rows ? undefined : text}
          spellCheck={false}
          autoComplete="off"
          placeholder={
            touch && !quickPaste
              ? '長按貼上文字卡，圖片無法比對'
              : size
                ? '貼上文字卡，圖片無法比對'
                : '貼上朋友的 Lean 文字卡'
          }
          onChange={(e) => {
            const value = e.currentTarget.value
            if (!localComparison) {
              setPasteError('')
              return paste(value)
            }
            acceptPaste(value)
          }}
        />
      </div>
    </>
  )
  const otherMode = tier !== isTier
  const shared =
    rows
      ?.flatMap((r) => {
        const mine = tier ? ratings[r.id] : answers[r.id]
        return typeof mine === 'number' ? [{ ...r, mine, distance: Math.abs(r.point - mine) }] : []
      })
      .sort((a, b) => (order ? order.indexOf(a.id) - order.indexOf(b.id) : b.distance - a.distance)) ?? []
  const count = shared.length
  const same = shared.filter((r) => r.distance === 0).length
  const near = shared.filter((r) => r.distance === 1).length
  const completed = count > 0 && !missing.length && !editing
  useLayoutEffect(() => {
    if (!active || !completed) return
    const footer = result.current?.querySelector('.friend-breakdown')
    const table = result.current?.querySelector('table')
    const sheet = footer?.closest('dialog')
    if (!footer || !table || !sheet) return
    const update = () => {
      // The sticky summary may hide even an entire row with no partial row showing.
      footer.toggleAttribute(
        'data-more',
        table.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1,
      )
    }
    const resize = new ResizeObserver(update)
    resize.observe(sheet)
    resize.observe(table)
    resize.observe(footer)
    sheet.addEventListener('scroll', update)
    update()
    return () => {
      sheet.removeEventListener('scroll', update)
      resize.disconnect()
    }
  }, [active, completed])
  const Status = isTier ? 'small' : 'p'
  const badge = (p: number) =>
    tier ? (
      <b className="tp-badge" style={{ background: tierColors[p] }}>
        {tierLabels[p]}
      </b>
    ) : (
      <span data-point={p}>{labels[p]}</span>
    )
  return (
    <>
      {entry}
      {reading &&
        outlet &&
        createPortal(
          <dialog
            className="friend-report"
            ref={report}
            aria-label={outlet.name + ' · 報導'}
            onCancel={(e) => {
              e.stopPropagation()
              e.preventDefault()
              read(false)
            }}
          >
            <div className="pl-row pl-head">
              <b>
                {outlet.name} · 報導
                {!tier && outletScope[outlet.id] && (
                  <small className="pl-caption">{outletScope[outlet.id]}</small>
                )}
              </b>
              <button aria-label="回到比對" type="button" onClick={() => read(false)}>
                <X size={20} />
              </button>
            </div>
            <Reference
              item={outlet}
              period={period}
              close={() => read(false)}
              returnLabel="回到比對"
              current={answers[outlet.id]}
              answer={tier ? undefined : answerFromReport}
              tier={tier ? { level: ratings[outlet.id], assign: answerFromReport } : undefined}
            />
          </dialog>,
          document.body,
        )}
      {(invalid || rows) && (
        <div
          ref={result}
          className="friend-result"
          tabIndex={-1}
          role="group"
          aria-label="比對結果"
          onKeyDown={(e) => {
            if (editing && e.key === 'Escape' && !reading && !e.nativeEvent.isComposing) {
              e.preventDefault()
              finishEdit()
              return
            }
            pageAnswers(e)
          }}
        >
          <div className="friend-score" data-invalid={!rows}>
            <Status id={id + '-status'} role="status">
              {!rows && <strong>讀不到文字卡</strong>}
              {pasteError
                ? pasteError
                : (error ?? (
                    <>
                      {otherMode && (tier ? '評價卡 · ' : '立場卡 · ')}
                      {count ? (
                        <>
                          <strong>
                            {count === same
                              ? missing.length
                                ? '目前相同'
                                : '完全相同'
                              : count - same + ' 家不同'}
                          </strong>
                          {' ／ 已比 ' + count + (missing.length ? '/' + rows?.length : '') + '\u00a0家'}
                          <span className="pl-sr">
                            {same} 家{tier ? '同級' : '相同'}
                          </span>
                        </>
                      ) : (
                        <>
                          <strong>已讀到 {rows?.length} 家</strong>
                          <span className="friend-next">
                            {(replyingTier ? ranked : answered).length
                              ? '尚無共同媒體，補答一家就能比'
                              : '答一家就能比'}
                          </span>
                        </>
                      )}
                      {!recent && text.trim() === outgoing && (
                        <small className="friend-next">和你的文字卡一樣，請確認來源。</small>
                      )}
                      {otherPeriod && (
                        <span className="friend-period">
                          {otherPeriod === undatedPeriod
                            ? '觀察期間不明，僅供參考'
                            : '觀察期間不同，僅供參考'}
                          <br />
                          我　 {period}
                          <br />
                          朋友 {otherPeriod}
                        </span>
                      )}
                    </>
                  ))}
            </Status>
            <button
              type="button"
              className="pl-link friend-reset"
              onClick={() => {
                if (localComparison && rows) setReplacing(true)
                else clearInput()
                requestAnimationFrame(() => {
                  const field = input.current
                  if (
                    field?.closest('dialog[open] .sp-friends[open]') &&
                    !field.closest('[hidden]') &&
                    (!document.activeElement?.closest('dialog button') ||
                      document.activeElement.matches('.friend-reset'))
                  )
                    field.focus()
                })
              }}
            >
              {rows ? '換一張' : '清除'}
            </button>
          </div>
          {rows && !editing && paused && missing.length > 0 && (
            <button className="pl-link friend-more" onClick={() => pause(false)}>
              繼續補答 · {missing.length} 家
            </button>
          )}
          {count > 0 && !tier && selected.length < answered.length && (
            <small className="friend-scope">比對全部已答，分享只含勾選的媒體。</small>
          )}
          {count > 0 && (
            <table aria-label={tier ? '評價比對' : '立場比對'}>
              <thead>
                <tr className="sp-pair">
                  <th>媒體</th>
                  <th>
                    我 <Pencil size={12} aria-hidden />
                  </th>
                  <th>朋友</th>
                </tr>
              </thead>
              <tbody>
                {shared.map((r) => (
                  <tr
                    className="sp-pair"
                    key={r.id}
                    data-recent={r.id === recent}
                    data-editing={r.id === edit}
                    data-different={r.distance > 0}
                  >
                    <th scope="row">
                      <div className="friend-outlet">
                        {r.id === recent ? (
                          <button
                            type="button"
                            className="pl-link friend-undo"
                            aria-label={(last?.edited ? '撤銷改答的' : '撤銷剛補答的') + r.name}
                            onClick={undoReply}
                          >
                            撤銷
                          </button>
                        ) : (
                          <Logo media={media.find((m) => m.id === r.id)!} size={26} />
                        )}
                        {r.name}
                      </div>
                    </th>
                    <td>
                      <button
                        type="button"
                        className="friend-edit"
                        aria-label={'改答' + r.name + '，' + (tier ? tierLabels : labels)[r.mine]}
                        aria-pressed={edit === r.id}
                        onClick={() => (edit === r.id ? finishEdit() : setEdit(r.id))}
                      >
                        {badge(r.mine)}
                      </button>
                    </td>
                    <td>{badge(r.point)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {completed && (
            <div className="friend-breakdown" role="group" aria-label="你和朋友的評分差距">
              <button
                type="button"
                aria-label="下一頁比對結果"
                className="friend-page"
                onClick={(event) => {
                  const box = result.current
                  const sheet = event.currentTarget.closest('dialog')
                  if (box && sheet) scrollAnswers(box, sheet, 1)
                }}
              >
                <ChevronDown size={18} aria-hidden />
              </button>
              {['相同', '差一格', '差兩格以上'].map((label, i) => {
                const n = [same, near, count - same - near][i]
                return (
                  <span key={label}>
                    {label}
                    <b>{n} 家</b>
                    <i aria-hidden>
                      <span style={{ width: (100 * n) / count + '%' }} />
                    </i>
                  </span>
                )
              })}
            </div>
          )}
          {rows && pending && outlet && (
            <div className="friend-first">
              {pendingMark && pending && (
                <div className="friend-mark" data-pale={paleMarks.has(pending.id)} aria-hidden>
                  <img alt="" src={pendingMark} draggable={false} />
                </div>
              )}

              <div className="rp-action-head" aria-live="polite">
                <strong>
                  <Logo media={outlet} size={24} />
                  <span>
                    {editing ? '改答 · ' + pending.name : pending.name + (tier ? '排哪級？' : '偏哪邊？')}
                    {(skipped(pending.id) || (!tier && outletScope[pending.id])) && (
                      <small>
                        {[skipped(pending.id) && '曾略過', !tier && outletScope[pending.id]]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    )}
                  </span>
                </strong>
                <button
                  type="button"
                  className="pl-link friend-read"
                  aria-haspopup="dialog"
                  aria-label={'看報導，' + pending.name}
                  onClick={() => read(true)}
                >
                  <ReportMark item={outlet} period={period} /> 看報導
                </button>
                <button
                  type="button"
                  className="pl-link rp-back"
                  onClick={() => {
                    if (editing) return finishEdit()
                    if (missing.length === 1) return pause(true)
                    cycling.current = true
                    choose((index + 1) % missing.length)
                  }}
                >
                  {editing ? '取消' : missing.length > 1 ? '換一家' : '先不答'}
                </button>
              </div>
              <div
                role="group"
                className="rp-answer"
                aria-label={pending.name + (tier ? '的整體評價' : '的整體立場印象')}
              >
                {(tier ? tierLabels : labels).map((word, i) => (
                  <button
                    type="button"
                    key={word}
                    aria-pressed={editing ? original === i : undefined}
                    style={tier ? { background: tierColors[i], color: '#17191c' } : undefined}
                    onKeyDown={(e) => {
                      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
                      if (e.altKey || e.ctrlKey || e.metaKey) return
                      const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: 4 }[e.key]
                      if (target === undefined) return
                      e.preventDefault()
                      e.currentTarget.parentElement
                        ?.querySelectorAll('button')
                        [target]?.focus({ preventScroll: true })
                    }}
                    onClick={(e) => {
                      // Each tap in the same burst extends the guard to the next outlet.
                      const elapsed = e.timeStamp - answeredAt.current
                      answeredAt.current = e.timeStamp
                      if (e.detail && elapsed < 200) return
                      released.current =
                        e.detail && (editing || missing.length === 1)
                          ? { x: e.clientX, y: e.clientY, time: e.timeStamp }
                          : undefined
                      answerPending(i as Point)
                    }}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
