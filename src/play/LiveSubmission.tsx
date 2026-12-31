import {
  createContext,
  useContext,
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ArrowUpRight, ChevronDown, Image, TriangleAlert } from 'lucide-react'
import { api, type Session, type User } from '../api'
import { ALL_MEDIA } from '../catalog'
import { LIVE_DAYS, LIVE_POLICY, type LiveKind, type LiveMine, type LiveSubmission } from '../liveContract'
import { Logo, media } from './Logo'
import { labels, type Point, type Ratings } from './scale'
import { tierColors, tierLabels } from './tierPoster'
import './LiveSubmission.css'

// Sign-in happens in another tab. Refresh identity without navigating away from
// an anonymous draft, and never keep account-bound consent across a tab switch.
function useSessionState() {
  const [session, setSession] = useState<Session>()
  const [failed, fail] = useState(false)
  const [attempt, refresh] = useState(0)
  useEffect(() => {
    let generation = 0
    async function read() {
      const request = ++generation
      if (document.hidden) return setSession(undefined)
      try {
        const current = await api<Session>('/api/me')
        if (request !== generation) return
        if (
          typeof current?.google !== 'boolean' ||
          (current.user !== null && (typeof current.user?.id !== 'string' || !current.user.id))
        )
          throw Error()
        setSession(current)
        fail(false)
      } catch {
        if (request !== generation) return
        setSession(undefined)
        fail(true)
      }
    }
    // Account settings and OAuth run in a separate tab. A second window can
    // stay visible throughout a logout, so visibility alone is insufficient.
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('lean-session')
    function invalidate() {
      setSession(undefined)
      void read()
    }
    if (channel) channel.onmessage = invalidate
    void read()
    window.addEventListener('focus', read)
    window.addEventListener('pageshow', invalidate)
    document.addEventListener('visibilitychange', read)
    return () => {
      generation++
      window.removeEventListener('focus', read)
      channel?.close()
      window.removeEventListener('pageshow', invalidate)
      document.removeEventListener('visibilitychange', read)
    }
  }, [attempt])
  const retry = useCallback(() => refresh((n) => n + 1), [])
  return { session, failed, retry }
}

const LiveSession = createContext<ReturnType<typeof useSessionState>>({
  session: undefined, failed: false, retry: () => {},
})

export function LiveSessionProvider({ children }: { children: ReactNode }) {
  const state = useSessionState()
  return <LiveSession value={state}>{children}</LiveSession>
}

export function useLiveSession() {
  return useContext(LiveSession)
}

type Props = { kind: LiveKind; ratings: Ratings | Record<string, number> }

// A review opened while a result is saving must not offer the same answers
// for manual submission. Keep writes ordered across preview unmounts.
export const pendingCards: Partial<Record<LiveKind, Promise<void>>> = {}

// Revisiting the result after withdrawal must not submit the same draft again.
// Editing an answer creates a new draft. Nothing is persisted in browser storage.
export const withdrawnDrafts = new WeakSet<object>()

// The review can open at the bottom of a sheet. Reveal it once the account
// check finishes, without moving keyboard focus or scrolling a sheet behind it.
function showReview(node: HTMLElement | null) {
  const panel = node?.closest('.tp-community[data-join][open]')
  if (!panel || (document.querySelector('dialog[open]') && !panel.closest('dialog[open]'))) return
  panel.scrollIntoView({ block: 'nearest' })
}

export function LiveSubmission({ kind, ratings }: Props) {
  const auth = useLiveSession()
  return <LiveReview auth={auth} kind={kind} ratings={ratings} />
}

export function LiveReview({
  auth: { session, failed, retry },
  kind,
  ratings,
  emptyAction,
}: Props & { auth: ReturnType<typeof useLiveSession>; emptyAction?: ReactNode }) {
  const [started, setStarted] = useState(false)
  const loginHint = useId()
  const managing = !!useContext(SavedEditor)
  const user = session?.user
  return (
    <div className="live-submission">
      {failed ? (
        <div role="alert" ref={showReview}>
          無法確認登入狀態。
          <button className="pl-link" onClick={retry}>
            重試
          </button>
        </div>
      ) : !session ? (
        <p role="status">確認登入狀態中…</p>
      ) : user?.provider === 'google' ? (
        <MyVotes
          key={user.id + kind}
          user={user}
          kind={kind}
          ratings={ratings}
          recheck={retry}
          emptyAction={emptyAction}
        />
      ) : (
        <div className="live-login" ref={showReview}>
          {session.google ? (
            <>
              <p id={loginHint}>
                {user
                  ? '加入統計需使用 Google，這會切換目前登入的帳號。'
                  : managing
                    ? '登入後製圖會自動儲存並計入公開統計。可用已提交的評分製圖或撤回。'
                    : '登入後製圖會自動儲存並計入公開統計。'}
              </p>
              <a
                href="/auth/google"
                className={managing ? 'reader-action' : 'pl-btn pl-main'}
                target="_blank"
                rel="noopener noreferrer"
                aria-describedby={loginHint}
                onClick={() => setStarted(true)}
              >
                使用 Google 登入 <ArrowUpRight size={16} aria-hidden />
                <span className="pl-sr">（另開分頁）</span>
              </a>
            </>
          ) : (
            <p role="status">Google 登入暫時無法使用。</p>
          )}
          {(started || !session.google) && (
            <button type="button" className="pl-link" onClick={retry}>
              重新確認登入狀態
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function validLevel(n: unknown): n is Point {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 4
}

// Never extend retention for unchanged votes or remove earlier answers
// that happen to be outside this draft.
export function draftRatings(ratings: Props['ratings'], previous?: LiveMine['answers']) {
  const answers: Record<string, number> = {}
  for (const { id } of media) {
    const level = ratings[id]
    if (validLevel(level) && previous?.[id] !== level) answers[id] = level
  }
  return answers
}

async function votes(kind: LiveKind, userId: string, change?: LiveSubmission | number) {
  if (change === undefined) await pendingCards[kind]
  const removing = typeof change === 'number'
  const headers = new Headers({ 'X-Lean-User': userId, Accept: 'application/json' })
  if (removing) headers.set('X-Lean-Revision', String(change))
  else if (change) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/live/' + kind + '/mine', {
    method: removing ? 'DELETE' : change ? 'POST' : 'GET',
    headers,
    body: removing || !change ? undefined : JSON.stringify(change),
    cache: 'no-store',
    credentials: 'same-origin',
    referrerPolicy: 'origin',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw response.status
  const mine: LiveMine = await response.json()
  if (
    typeof mine.active !== 'boolean' ||
    !Number.isSafeInteger(mine.revision) ||
    mine.revision < 0 ||
    !mine.answers ||
    typeof mine.answers !== 'object' ||
    Array.isArray(mine.answers) ||
    !Object.values(mine.answers).every(validLevel)
  )
    throw Error()
  return mine
}

function VoteList({ kind, answers }: { kind: LiveKind; answers: Record<string, number> }) {
  const colors = kind === 'tiers' ? tierColors : ['#2860d7', '#8cbaff', '#b4bfcc', '#69d4b0', '#008467']
  const rows = Object.entries(answers)
  const listId = useId()
  const [expanded, setExpanded] = useState(false)
  const preview = 5
  return (
    <>
      <ul className="tp-check" id={listId}>
        {(expanded ? rows : rows.slice(0, preview)).map(([id, value]) => {
          const outlet = media.find((m) => m.id === id)
          return (
            <li key={id}>
              {outlet && <Logo media={outlet} size={24} />}
              {outlet?.name ?? ALL_MEDIA.find((m) => m.id === id)?.name ?? id}
              <b
                className="tp-badge"
                style={{
                  background: colors[value],
                  color: kind === 'scale' && (value === 0 || value === 4) ? 'white' : undefined,
                }}
              >
                {(kind === 'tiers' ? tierLabels : labels)[value]}
              </b>
            </li>
          )
        })}
      </ul>
      {rows.length > preview && (
        <button
          type="button"
          className="pl-link live-more"
          aria-controls={listId}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收起清單' : '展開其餘 ' + (rows.length - preview) + ' 家'}
          <ChevronDown size={16} aria-hidden />
        </button>
      )}
    </>
  )
}

// Only the account manager mounts an editor. Account answers never enter
// the ongoing round, and all editor state dies with the account or revision.
export type SavedRatings = { kind: LiveKind; answers: Record<string, Point> }
export const SavedEditor = createContext<ComponentType<SavedRatings> | null>(null)

export function SavedPoster({
  kind,
  answers,
  expanded,
}: {
  kind: LiveKind
  answers: LiveMine['answers']
  expanded: boolean
}) {
  const Editor = useContext(SavedEditor)
  const [open, toggle] = useState(false)
  // Refreshing public totals must not invalidate an in-flight PNG export.
  const current = useMemo(() => {
    const ratings: Record<string, Point> = {}
    for (const { id } of media) {
      const value = answers[id]
      if (validLevel(value)) ratings[id] = value
    }
    return ratings
  }, [answers])
  const count = Object.keys(current).length
  if (!Editor || !count) return null
  return (
    <div className="live-saved">
      {!expanded && (
        <button className="pl-link" aria-expanded={open} onClick={() => toggle(!open)}>
          <Image aria-hidden size={17} /> {open ? '收起圖卡' : '用已提交的評分製圖'}
        </button>
      )}
      {(expanded || open) && (
        <>
          {count !== Object.keys(answers).length && <p>僅顯示目前名單內的 {count} 家。</p>}
          <Editor kind={kind} answers={current} />
        </>
      )}
    </div>
  )
}

function MyVotes({
  kind, ratings, user, recheck, emptyAction,
}: Props & { user: User; recheck: () => void; emptyAction?: ReactNode }) {
  const managing = !!useContext(SavedEditor)
  const [mine, setMine] = useState<LiveMine>()
  const [failed, fail] = useState(false)
  const [pending, busy] = useState(false)
  const [attempt, refresh] = useState(0)
  const [notice, message] = useState('')
  const [consent, agree] = useState('')
  const instance = useId()
  const status = useRef<HTMLDivElement>(null)
  const subject = kind === 'scale' ? '立場評分' : '從夯到拉評價'
  const retry = () => refresh((n) => n + 1)

  useEffect(() => {
    let current = true
    const update = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.kind === kind && detail?.source !== instance) {
        message('')
        retry()
      }
    }
    window.addEventListener('lean-live-change', update)
    setMine(undefined)
    agree('')
    fail(false)
    votes(kind, user.id).then(
      (data) => {
        if (current) setMine(data)
      },
      (error) => {
        if (!current) return
        fail(true)
        if (error === 401) recheck()
      },
    )
    return () => {
      current = false
      window.removeEventListener('lean-live-change', update)
    }
  }, [kind, user.id, attempt, instance, recheck])

  if (!mine)
    return failed ? (
      <div role="alert" ref={showReview}>
        無法確認已提交的評分。
        <button
          className="pl-link"
          onClick={() => {
            recheck()
            retry()
          }}
        >
          重試
        </button>
      </div>
    ) : (
      <p role="status">讀取已提交的評分…</p>
    )

  const answers = draftRatings(ratings, mine.answers)
  const previous = Object.keys(mine.answers).length
  const count = Object.keys(answers).length
  const submission: LiveSubmission = { policy: LIVE_POLICY, consent: true, answers, revision: mine.revision }
  const preview = JSON.stringify(submission)
  const checked = consent === preview

  async function change(remove: boolean) {
    if (!mine || pending) return
    if (remove) {
      if (
        !previous ||
        !window.confirm('撤回這個帳號全部 ' + previous + ' 家的' + subject + '？本頁草稿會保留。')
      )
        return
    } else if (!checked || !count || !mine.active) return
    busy(true)
    agree('')
    message(remove ? '撤回中…' : '提交中…')
    try {
      const result = await votes(kind, user.id, remove ? mine.revision : submission)
      if (remove) withdrawnDrafts.add(ratings)
      else withdrawnDrafts.delete(ratings)
      setMine(result)
      message(remove ? '已撤回，保留本頁草稿。' : '已提交 ' + count + ' 家，統計已更新。')
      // The same survey can also be open underneath a poster dialog.
      window.dispatchEvent(new CustomEvent('lean-live-change', { detail: { kind, source: instance } }))
      requestAnimationFrame(() => status.current?.focus())
    } catch (error) {
      if (error === 401 || error === 403) recheck()
      message(
        error === 409
          ? '評分已在其他地方更新，請重新確認。'
          : error === 401
            ? '登入狀態已改變，請重新確認。'
            : error === 400
              ? '請重新核對媒體名單與評分。'
              : '無法確認結果，請核對送件紀錄。',
      )
      retry()
    } finally {
      busy(false)
    }
  }

  return (
    <>
      {!managing && (
        <div className="live-identity" ref={showReview}>
          <b>{user.name}</b> · Google 帳號
        </div>
      )}
      <div className="live-notice" role="status" ref={status} tabIndex={-1}>
        {notice}
      </div>
      {previous > 0 && (
        <div className="live-sent">
          <details>
            <summary>已提交 {previous} 家</summary>
            <VoteList kind={kind} answers={mine.answers} />
          </details>
          <SavedPoster key={mine.revision} kind={kind} answers={mine.answers} expanded={!count} />
          <button
            type="button"
            className="pl-link live-withdraw"
            disabled={pending}
            onClick={() => change(true)}
          >
            全部撤回
          </button>
        </div>
      )}
      {!mine.active ? (
        <p>目前暫停收件。</p>
      ) : count > 0 ? (
        <>
          <b>待提交 · {count} 家</b>
          <VoteList kind={kind} answers={answers} />
          <p className="pl-muted">提交這 {count} 家，與圖卡選取無關。</p>
          <p className="live-risk" id={instance}>
            <TriangleAlert size={18} aria-hidden />
            <span>
              <strong>第一筆起即時公開統計。</strong>樣本少時，別人可能從統計變化推知你的選擇。
            </span>
          </p>
          <p>評分與同意紀錄會連結帳號，最多保存 {LIVE_DAYS} 天。帳號不公開，可隨時撤回。</p>
          <label className="tp-agree">
            <input
              type="checkbox"
              checked={checked}
              disabled={pending}
              aria-describedby={instance}
              onChange={(event) => agree(event.target.checked ? preview : '')}
            />
            我了解風險，同意加入即時統計
          </label>
          <button
            type="button"
            className="pl-btn pl-main live-submit"
            disabled={pending || !checked}
            onClick={() => change(false)}
          >
            提交{subject} · {count} 家
          </button>
        </>
      ) : !previous && managing ? (
        <div className="reader-empty">
          <strong>{kind === 'scale' ? '尚未提交立場評分' : '尚未提交媒體評價'}</strong>
          {emptyAction}
        </div>
      ) : !previous ? (
        <p className="pl-muted">評一家後就能自願提交。</p>
      ) : null}
    </>
  )
}
