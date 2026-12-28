import './play.css'
import { useSheetBack } from './useSheetBack'
import { createRoot } from 'react-dom/client'
import { useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  Pencil,
  LockKeyhole,
  GalleryHorizontalEnd,
  Layers,
  Search,
  Images,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { Wordmark } from '../art/Art'
import { observationPeriod } from '../model'
import { bundle, Logo, matchesMedia, media } from './Logo'
import SlideCard from './SlideCard'
import ScaleBoard from './ScaleBoard'
import ScaleShare from './ScaleShare'
import { scalePoster, type PosterFormat, type PosterTheme } from './scalePoster'
import { spectrum } from './posterTraffic'
import { labels, type Ratings, type Point } from './scale'
import AiRoundPanel from './AiRoundPanel'
import { Reference } from './Reference'
const shortNames: Record<string, string> = {
  NOWnews今日新聞: 'NOWnews',
  Yahoo新聞: 'Yahoo',
  更生新聞網: '更生',
  自由時報: '自由',
  公視新聞: '公視',
  'ETtoday 新聞雲': 'ETtoday',
  公民行動影音紀錄資料庫: '公庫',
  中央廣播電臺: '央廣',
  環境資訊中心: '環資',
  聯合新聞網: '聯合',
  三立新聞網: '三立',
  TVBS新聞網: 'TVBS',
  民視新聞網: '民視',
  中時新聞網: '中時',
  台視新聞網: '台視',
  華視新聞網: '華視',
  壹蘋新聞網: '壹蘋',
  梅花新聞網: '梅花',
  'LINE TODAY': 'LINE',
  FTNN新聞網: 'FTNN',
  Newtalk新聞: '新頭殼',
  'Taipei Times': '台北時報',
  匯流新聞網: '匯流',
  中廣新聞網: '中廣',
  中天新聞網: '中天',
  關鍵評論網: '關鍵評論',
  大愛電視: '大愛',
}
const boards = [SlideCard, ScaleBoard]
const get = (id: string) => media.find((m) => m.id === id)!
const period = observationPeriod()
type Panel = 'privacy' | 'preview' | 'ai' | 'help' | 'news' | 'list' | 'result'
const titles = {
  privacy: '這次的答案',
  preview: '圖卡版型',
  ai: 'AI 加題',
  help: '怎麼玩？',
  news: '報導',
  list: '挑一家媒體',
  result: '預覽圖卡',
}

function Sheet({
  close,
  title,
  resume,
  children,
}: {
  close: () => void
  title: string
  resume?: boolean
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [warning, warn] = useState('')
  function dismissPreview() {
    const sheet = dialog.current
    // Keep typed content until the reader confirms leaving the sheet.
    if (sheet && title === titles.result) {
      const fields = []
      if (sheet.querySelector<HTMLInputElement>('.sp-author input')?.value) fields.push('署名')
      if (sheet.querySelector<HTMLTextAreaElement>('#sp-pasted')?.value) fields.push('比對文字')
      if (fields.length) {
        warn('離開將清除' + fields.join('與'))
        sheet.querySelector<HTMLButtonElement>('.pl-head button')?.focus({ preventScroll: true })
        return
      }
    }
    close()
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.scrollTop = 0
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        dismissPreview()
      }}
      onClick={(event) => {
        if (event.target !== dialog.current) return
        const r = dialog.current.getBoundingClientRect()
        if (
          event.clientY < r.top ||
          event.clientY > r.bottom ||
          event.clientX < r.left ||
          event.clientX > r.right
        )
          dismissPreview()
      }}
    >
      <div className="pl-row pl-head">
        <b>
          {title}
          {title === titles.result && (
            <small className="pl-caption" role="status">
              {warning || '兩側為所選媒體的流量占比'}
            </small>
          )}
        </b>
        {resume || warning ? (
          <button
            className="pl-link pl-resume"
            onClick={warning ? close : dismissPreview}
            data-confirm={!!warning}
            onBlur={() => warn('')}
          >
            <ArrowLeft size={16} aria-hidden /> {warning ? '確認離開' : '繼續填寫'}
          </button>
        ) : (
          <button aria-label="關閉" onClick={dismissPreview}>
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
}: {
  answers: Ratings
  skippedOnly: boolean
  jump: (id: string) => void
}) {
  const [q, search] = useState('')
  const [group, filter] = useState(skippedOnly ? 3 : 0)
  const visible = media.filter(
    (m) =>
      [
        true,
        answers[m.id] === undefined,
        typeof answers[m.id] === 'number',
        answers[m.id] === 'skip',
        bundle.ranked.includes(m.id),
      ][group] && matchesMedia(m, q),
  )
  return (
    <>
      <input
        type="search"
        placeholder="搜尋名稱或簡稱"
        aria-label="搜尋媒體"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <div className="pl-themes">
        {['全部', '未填', '已填', '略過', '前 ' + bundle.ranked.length].map((name, i) => (
          <button key={name} aria-pressed={group === i} onClick={() => filter(i)}>
            {name}
          </button>
        ))}
      </div>
      {visible.length ? (
        <small>{visible.length} 家 · 點選前往作答或修改</small>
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
        <button className="pl-pick" key={m.id} onClick={() => jump(m.id)}>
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
function Play() {
  const sheetTap = useRef<{ x: number; y: number; time: number; picked: boolean } | undefined>(undefined)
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
    if (event.type === 'pointerdown') pressedOutside.current = !panel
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
    if (!last || (event.type === 'click' && !event.detail)) return
    // A picker row can sit directly above the newly selected outlet's
    // reports. Allow a quick lookup but keep the full guard on all edits.
    const lookup = last.picked && event.target instanceof Element && event.target.closest('.slide-news')
    if (
      performance.now() - last.time < (lookup ? 165 : 330) &&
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
  const selection = scope?.ids
  const [format, setFormat] = useState<PosterFormat>('4:5')
  const [logos, setLogos] = useState(true)
  const [full, setFull] = useState(() => new Set(media.map((m) => m.id)))
  const [theme, setTheme] = useState<PosterTheme>(() =>
    matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  )
  const [id, select] = useState(media[0].id)
  const [resume, remember] = useState<string>()
  const [jumpId, locate] = useState(0)
  const [round, pickRound] = useState<number>()
  const rounds = bundle.rounds ?? []
  const [panel, open] = useState<Panel | undefined>(() =>
    location.hash === '#ai' || document.documentElement.hasAttribute('data-open-ai') ? 'ai' : undefined,
  )
  const [subject, focus] = useState(id)
  const [confirm, ask] = useState(false)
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
    if (panel) return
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
  const Board = boards[mode]
  const OtherMode = mode ? GalleryHorizontalEnd : Layers
  const close = () => {
    pickRound(undefined)
    open(undefined)
    ask(false)
  }
  // Switching the menu to the board replaces that layer. A sheet on
  // the board adds another step, so Back never skips over the board.
  function backFromPanel() {
    // Browser Back isn't a double tap on a dismiss button. The next tap
    // is intentional even if it lands under a previously used control.
    sheetTap.current = undefined
    close()
  }
  useSheetBack(mode === 1 || !!panel, mode === 1 ? () => switchTo(0) : backFromPanel)
  useSheetBack(mode === 1 && !!panel, backFromPanel)
  function rate(key: string, value: Ratings[string]) {
    undoAfter.current = -Infinity
    setReverted(undefined)
    const before = answers[key]
    if (before === value) return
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
    // Give a restored answer a little extra protection against being erased.
    // Ordinary backtracking should keep pace with consecutive answers.
    undoAfter.current = event.timeStamp + (last.before === undefined ? 165 : 480)
    // Going back through a clear still belongs to the original edit session,
    // even when the user jumped into the middle of the roster.
    const back = resume ?? id
    remember(
      mode === 0 && last.before !== undefined && answers[back] === undefined && back !== last.id
        ? back
        : undefined,
    )
    locate((n) => n + 1)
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
    const back = resume
    remember(undefined)
    if (back && answers[back] === undefined && key !== back) return select(back)
    const i = media.findIndex((m) => m.id === key)
    const remaining = [...media.slice(i + 1), ...media.slice(0, i)]
    const pending =
      remaining.find((m) => answers[m.id] === undefined) ??
      (answers[key] !== undefined ? remaining.find((m) => answers[m.id] === 'skip') : undefined)
    if (pending) select(pending.id)
    else if (answered.some((m) => m.id !== key) || value !== 'skip') open('result')
    else open('list')
  }
  const item = get(subject)
  const recent = history.at(-1)?.id
  const seenAll = answered.length + skipped.length === media.length
  const fillingSkipped = mode === 0 && seenAll && answers[id] === 'skip'
  const feedback =
    reverted ||
    (recent &&
      (mode !== 0 ||
        fillingSkipped ||
        answers[id] === undefined ||
        (recent === id && (seenAll || (!resume && history.at(-1)?.before !== undefined)))))
  const first = answered.length === 0
  const hasDraft = !first || skipped.length > 0
  useLayoutEffect(() => {
    if (hasDraft || history.length || !reverted) return
    const timer = window.setTimeout(() => setReverted(undefined), 1400)
    return () => window.clearTimeout(timer)
  }, [hasDraft, history.length, reverted])
  useLayoutEffect(() => {
    if (!hasDraft) return
    function confirmLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirmLeaving)
    return () => window.removeEventListener('beforeunload', confirmLeaving)
  }, [hasDraft])
  const revisit = !!(seenAll && skipped.length && mode === 0)
  const progress = revisit
    ? '待補 ' + skipped.length
    : seenAll
      ? '已看完'
      : !first
        ? '已填 ' + answered.length
        : skipped.length
          ? '略過 ' + skipped.length
          : ''
  const chosen = answered.filter((m) => !selection || selection.includes(m.id)).length
  const fixedAll = !!selection && chosen > 0 && chosen === answered.length
  const picker = (
    <button
      className="pl-progress"
      onClick={() => open('list')}
      aria-label={
        (seenAll || (first && skipped.length > 0)
          ? '挑媒體 ' + progress + '，'
          : !hasDraft && mode === 0
            ? '挑媒體 ' + media.length + ' 家，'
            : '挑媒體 ') +
        '已填 ' +
        answered.length +
        (first && skipped.length > 0 && !seenAll ? ' 家' : ' 家，略過 ' + skipped.length + ' 家') +
        '，共 ' +
        media.length +
        ' 家，可改答'
      }
    >
      <Search size={17} aria-hidden />
      挑媒體
      {progress && <small>{progress}</small>}
    </button>
  )
  const editing = mode === 0 && answers[id] !== undefined && !fillingSkipped
  const pending = resume ?? media.find((m) => answers[m.id] === undefined)?.id
  const editLast = mode === 0 && recent && recent !== id && !reverted
  const displayed = editing ? id : !reverted && feedback ? recent : undefined
  const excluded =
    displayed &&
    typeof answers[displayed] === 'number' &&
    scope &&
    !scope.ids.includes(displayed) &&
    (editing || !scope.pool.has(displayed) || scope.cleared?.has(displayed))
  const freshCount =
    scope && excluded && !editing && !scope.pool.has(displayed)
      ? answered.filter((m) => !scope.pool.has(m.id) && !scope.ids.includes(m.id)).length
      : 0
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
  return (
    <main className="play" data-mode={mode} onClickCapture={guardReturn} onPointerDownCapture={guardReturn}>
      <header className="pl-row pl-top">
        <Wordmark />
        {mode === 1 ? (
          picker
        ) : (
          <button className="pl-link pl-privacy" aria-label="匿名作答與隱私" onClick={() => open('privacy')}>
            <LockKeyhole size={16} aria-hidden /> 匿名作答
          </button>
        )}
        <button className="pl-icon" onClick={() => open('help')} aria-label="更多玩法和資料說明">
          <MoreHorizontal size={22} />
        </button>
      </header>
      {mode === 1 && (
        <div className="pl-intro">
          <h1>各家媒體偏哪邊？</h1>
        </div>
      )}
      <Board
        key={mode === 0 ? jumpId : 'board'}
        clear={() => rate(id, undefined)}
        correction={reverted?.status}
        removesFromCard={selection?.includes(id)}
        editingSkip={editing && !!pending && answers[id] === 'skip'}
        picker={picker}
        jumpId={jumpId}
        media={media}
        ratings={answers}
        current={get(id)}
        select={select}
        rate={rate}
        next={next}
        news={(key) => {
          focus(key)
          open('news')
        }}
      />
      <div className="pl-dock" data-empty={!editing && !feedback && first && mode !== 0}>
        <span className="pl-sr" role="status" aria-atomic="true">
          {feedback && lastLabel ? lastLabel.name + '，' + lastLabel.status : ''}
        </span>
        {first && mode === 0 && !editing && !feedback && (
          <button className="pl-link pl-preview" onClick={() => open('preview')}>
            <span aria-hidden />
            看圖卡版型 <ArrowRight size={17} aria-hidden />
          </button>
        )}
        {editing && pending && (
          <button
            className="pl-back"
            aria-description={reverted ? '回到未填的' + get(pending).name : undefined}
            onClick={() => {
              select(pending)
              remember(undefined)
              setReverted(undefined)
            }}
          >
            {answers[id] === 'skip' ? (
              '保留略過'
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
                  (editLast ? (
                    <button
                      className="pl-edit"
                      aria-label={
                        '改答' + (shortNames[lastLabel!.name] ?? lastLabel!.name) + '，' + lastLabel!.status
                      }
                      aria-description={shortNames[lastLabel!.name] ? lastLabel!.name : undefined}
                      onClick={() => {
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
                        ? (reverted ? '再撤一步' : '撤銷') +
                          '，' +
                          get(recent).name +
                          '，' +
                          (answers[recent] === undefined ? '清除' : describe(answers[recent]))
                        : undefined
                    }
                  >
                    <Undo2 size={16} />
                    {reverted ? '再撤一步' : '撤銷'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {first && feedback && !editing && (
          <button className="pl-btn pl-example" onClick={() => open('preview')}>
            <Images size={17} aria-hidden /> 看圖卡版型
          </button>
        )}
        {!first && (
          <button className="pl-btn pl-main" onClick={() => open('result')}>
            <Images size={17} aria-hidden /> {chosen ? '預覽圖卡' : '選擇分享範圍'}
            {chosen > 0 && !fixedAll && (
              <span aria-hidden>
                {chosen}
                {chosen !== answered.length && '/' + answered.length}
              </span>
            )}
            {!panel && (excluded || fixedAll) && (
              <small key={displayed} className="pl-share-note" aria-live="polite">
                {!excluded
                  ? '已固定 ' + chosen + ' 家'
                  : editing
                    ? '這家未加入圖卡'
                    : freshCount > 1
                      ? freshCount + ' 家新答未加入'
                      : '上筆未加入圖卡'}
              </small>
            )}
            <span className="pl-sr">
              {!fixedAll && '，已選 ' + chosen + ' 家'}，共填 {answered.length} 家
            </span>
          </button>
        )}
      </div>
      {panel && (
        <Sheet
          key={panel}
          resume={panel === 'result' && !seenAll}
          close={close}
          title={panel === 'news' ? item.name + ' · ' + titles[panel] : titles[panel]}
        >
          {panel === 'ai' &&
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
              answers={answers}
              skippedOnly={revisit}
              jump={(key) => {
                remember(
                  mode === 0 && answers[key] !== undefined
                    ? (resume ?? (answers[id] === undefined ? id : undefined))
                    : undefined,
                )
                select(key)
                setReverted(undefined)
                locate((n) => n + 1)
                close()
              }}
            />
          )}
          {panel === 'privacy' && (
            <>
              <p>
                已填 {answered.length} 家，略過 {skipped.length} 家。答案只留在這個頁面，重整或關閉就會清除。
              </p>
              <p>圖卡預設匿名，可先挑要放上去的媒體。邀請連結不含答案和署名。</p>
            </>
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
              <p>選一家就能做圖。答案只留在本機，重整即清除。</p>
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
          {panel === 'result' && (
            <ScaleShare
              remaining={seenAll ? (revisit ? skipped.length : 0) : undefined}
              previousPool={scope?.pool}
              cleared={scope?.cleared}
              selection={selection}
              retain={(ids, previous, action) => {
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
                // Only restoring the untouched default is equivalent to undo.
                // An explicit subset stays fixed even when it covers all answers.
                if (action === 'restore' && scope?.restoreAuto && ids.length === answered.length) {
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
              close={() => (seenAll ? open('list') : close())}
              full={full}
              setFull={setFull}
              format={format}
              setFormat={setFormat}
              logos={logos}
              setLogos={setLogos}
              theme={theme}
              setTheme={setTheme}
            />
          )}
          {panel === 'help' && (
            <>
              <nav aria-label="切換作答方式">
                <button
                  className="pl-link"
                  onClick={() => {
                    remember(undefined)
                    switchTo(1 - mode)
                    close()
                  }}
                >
                  <OtherMode size={17} aria-hidden />
                  {mode ? '單張滑卡' : '整排拖放'}
                </button>
              </nav>
              <p>依你對近期政治報導的印象作答。「多元」指呈現不同立場。不熟悉可略過。</p>
              <p>
                左右滑動或點選，拉回取消。「挑媒體」可改答。左右鍵在單張預覽，Enter 確認，Esc 取消。整排拖動
                Logo 或用方向鍵直接作答，和單張共用答案。
              </p>
              <p>填一家就能做圖卡，預設匿名。答案不上傳，重整即清除。只分享你勾選的媒體。</p>
              <button className="pl-link pl-ai" onClick={() => open('ai')}>
                <Sparkles size={16} />
                試玩 AI 加題
              </button>
              <details className="pl-detail">
                <summary>資料來源與期間</summary>
                <p>
                  報導參考期間 {period}。共 {media.length} 家，前 {bundle.ranked.length} 家依網站雷達{' '}
                  {bundle.month.slice(0, 4)} 年 {bundle.month.slice(4)} 月新聞榜選出。若榜首為
                  Yahoo，作答時排在第四家。名單擷取於{' '}
                  {new Date(bundle.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}（台北）。
                </p>
                <p>
                  報導取自新文易數。預設列近 28
                  天搜尋結果中最新三篇，略過標為娛樂的文章。自行搜尋可看最多五篇。
                </p>
                <p>圖示取自新文易數、有影及媒體官網，權利歸各權利人。請勿轉傳試用檔。</p>
              </details>
              <button
                className="pl-btn"
                disabled={!history.length}
                onClick={() => {
                  if (!confirm) return ask(true)
                  remember(undefined)
                  setScope(undefined)
                  setReverted(undefined)
                  update({ answers: {}, history: [] })
                  select(media[0].id)
                  close()
                }}
              >
                {confirm ? '確定清除全部？' : '清除草稿'}
              </button>
            </>
          )}
        </Sheet>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Play />)
