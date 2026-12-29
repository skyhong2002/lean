import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, TriangleAlert } from 'lucide-react'
import { api, type Session, type User } from '../api'
import { ALL_MEDIA } from '../catalog'
import { LIVE_DAYS, LIVE_POLICY, type LiveKind, type LiveMine, type LiveSubmission } from '../liveContract'
import { Logo, media } from './Logo'
import { labels, type Ratings } from './scale'
import { tierColors, tierLabels } from './tierPoster'
import './LiveSubmission.css'

// Sign-in happens in another tab. Refresh identity without navigating away from
// an anonymous draft, and never keep account-bound consent across a tab switch.
export function useLiveSession() {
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

type Props = { kind: LiveKind; ratings: Ratings | Record<string, number> }

export function LiveSubmission({ kind, ratings }: Props) {
  const { session, failed, retry } = useLiveSession()
  const user = session?.user
  return (
    <div className="live-submission">
      {failed ? (
        <div role="alert">
          無法確認登入狀態。
          <button className="pl-link" onClick={retry}>
            重試
          </button>
        </div>
      ) : !session ? (
        <p role="status">確認登入狀態中…</p>
      ) : user?.provider === 'google' ? (
        <MyVotes key={user.id + kind} user={user} kind={kind} ratings={ratings} recheck={retry} />
      ) : (
        <>
          <p>可匿名試玩。提交或撤回即時統計需使用 Google 登入。</p>
          {session.google ? (
            <>
              <a href="/auth/google" className="pl-btn pl-main" target="_blank" rel="noopener noreferrer">
                使用 Google 登入 <ArrowUpRight size={16} aria-hidden />
              </a>
              <p className="pl-muted">
                {user && '這會切換目前登入的帳號。'}登入後請切回此分頁確認，答案不會自動送出。
              </p>
            </>
          ) : (
            <p role="status">Google 登入暫時無法使用。</p>
          )}
          <button type="button" className="pl-link" onClick={retry}>
            重新確認登入狀態
          </button>
        </>
      )}
    </div>
  )
}

function validLevel(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 4
}

async function votes(kind: LiveKind, userId: string, change?: LiveSubmission | number) {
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
  return (
    <ul className="tp-check" tabIndex={rows.length > 5 ? 0 : undefined}>
      {rows.map(([id, value]) => {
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
  )
}

function MyVotes({ kind, ratings, user, recheck }: Props & { user: User; recheck: () => void }) {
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
      <div role="alert">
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

  // Do not silently extend retention for unchanged votes or remove earlier
  // answers that happen to be outside the current draft.
  const answers: Record<string, number> = {}
  for (const { id } of media) {
    const level = ratings[id]
    if (validLevel(level) && mine.answers[id] !== level) answers[id] = level
  }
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
      <div className="live-identity">
        <b>{user.name}</b> · Google 帳號
      </div>
      <div className="live-notice" role="status" ref={status} tabIndex={-1}>
        {notice}
      </div>
      {previous > 0 && (
        <div className="live-sent">
          <details>
            <summary>已提交 {previous} 家</summary>
            <VoteList kind={kind} answers={mine.answers} />
          </details>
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
          <p className="pl-muted">
            包含本頁新增或修改的{subject}，與圖卡選取無關。每家只計最新一票，其他評分保持不變。
          </p>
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
      ) : (
        <p className="pl-muted">{previous ? '沒有新評分。' : '評一家後就能自願提交。'}</p>
      )}
    </>
  )
}
