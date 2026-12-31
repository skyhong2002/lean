import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { LockKeyhole, Trash2 } from 'lucide-react'
import { api, type Session } from '../api'
import { LIVE_POLICY, type LiveKind } from '../liveContract'
import { pendingCards, SavedEditor, SavedPoster, useLiveSession, withdrawnDrafts } from './LiveSubmission'

type Answers = Record<string, number>
type Card = { version: string; savedAt: number; answers: Answers }

type CardResult = { card: Card | null; publication?: 'included' | 'paused' | 'failed' }

async function cardRequest(
  kind: LiveKind, owner: string, change?: { answers: Answers; publish?: typeof LIVE_POLICY } | string,
): Promise<CardResult> {
  const headers = new Headers({ 'X-Lean-User': owner, Accept: 'application/json' })
  const deleting = typeof change === 'string'
  if (deleting) headers.set('X-Lean-Revision', change)
  else if (change) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/cards/' + kind, {
    method: deleting ? 'DELETE' : change ? 'POST' : 'GET',
    headers,
    body: change && !deleting ? JSON.stringify(change) : undefined,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    keepalive: true,
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw response.status
  const { card, publication } = await response.json()
  if (card === null && (!change || deleting)) return { card }
  if (!card?.version || !card.answers || typeof card.savedAt !== 'number') throw Error()
  return { card, publication }
}

export function GuestDraftHint() {
  return useLiveSession().session?.user === null ? ' · 重整會清除草稿' : null
}

// A trip to the homepage unmounts the preview, but the same draft survives.
// Remember guest draws too so logging in and returning never submits them.
const lastDraw = new WeakMap<object, string>()

export function useCardSave(kind: LiveKind, draft: object) {
  const auth = useLiveSession()
  const accountPreview = useContext(SavedEditor)
  const last = useRef('')
  const [notice, setNotice] = useState<{ owner?: string; text: string }>()
  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.kind === kind && detail.source !== 'card') setNotice(undefined)
    }
    window.addEventListener('lean-live-change', update)
    return () => window.removeEventListener('lean-live-change', update)
  }, [kind])
  const generated = useEffectEvent((answers: Answers) => {
    if (import.meta.env.MODE !== 'production-play' || accountPreview || !Object.keys(answers).length) return
    const key = JSON.stringify(answers)
    if (key === last.current) return
    last.current = key
    setNotice(undefined)
    if (lastDraw.get(draft) === key) return
    lastDraw.set(draft, key)
    if (auth.session?.user === null) return

    // Capture identity at draw time. A later login or a focus event must not
    // send an already rendered guest image to a different account.
    const identity = auth.session ? Promise.resolve(auth.session) : api<Session>('/api/me').catch(() => null)
    const save = async () => {
      const session = await identity
      if (session?.user === null) return
      const owner = session?.user?.id
      const report = (text: string) => {
        if (key === last.current) setNotice({ owner, text })
      }
      const allowRetry = () => {
        if (lastDraw.get(draft) === key) lastDraw.delete(draft)
      }
      if (!owner) {
        allowRetry()
        return report('無法確認登入狀態，圖卡未儲存。')
      }
      report('正在儲存評分…')
      try {
        const publish = session?.user?.provider === 'google' && !withdrawnDrafts.has(draft) ? LIVE_POLICY : undefined
        const { publication } = await cardRequest(kind, owner, { answers, publish })
        if (!publish) return report('已存至「我的圖卡」· 僅自己可見')
        if (withdrawnDrafts.has(draft)) return
        if (publication === 'included') {
          report('已儲存並計入公開統計')
          window.dispatchEvent(new CustomEvent('lean-live-change', { detail: { kind, source: 'card' } }))
        } else if (publication === 'paused') {
          report('已儲存 · 統計暫停收件')
        } else {
          report('已儲存 · 公開統計未更新')
        }
      } catch (error) {
        if (error !== 401 && error !== 409) allowRetry()
        report(error === 409 ? '紀錄已變更，請查看「我的圖卡」。' : '未能確認儲存，請查看「我的圖卡」。')
        if (error === 401) auth.retry()
      }
    }
    pendingCards[kind] = (pendingCards[kind] ?? Promise.resolve()).then(save)
  })
  const status = notice && (!notice.owner || auth.session?.user?.id === notice.owner)
    ? <small className="sp-status card-save" role="status">{notice.text}</small> : null
  return { generated, status }
}

export function PrivateCard({ kind, owner }: { kind: LiveKind; owner: string }) {
  const [card, setCard] = useState<Card | null>()
  const [expanded, toggle] = useState(false)
  const [error, fail] = useState('')
  const [removing, busy] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    fail('')
    setCard(undefined)
    async function load() {
      await pendingCards[kind]
      if (!current) return
      try {
        const result = await cardRequest(kind, owner)
        if (current) setCard(result.card)
      } catch {
        if (current) fail('無法讀取私人圖卡')
      }
    }
    void load()
    return () => { current = false }
  }, [kind, owner, attempt])

  async function remove() {
    if (!card || removing || !confirm('刪除這張私人圖卡？已提交的統計不受影響。')) return
    busy(true)
    try {
      await cardRequest(kind, owner, card.version)
      setCard(null)
    } catch {
      fail('無法確認刪除結果')
    } finally {
      busy(false)
    }
  }

  if (error) return (
    <p role="alert">
      {error} <button className="pl-link" onClick={() => retry(n => n + 1)}>重新讀取</button>
    </p>
  )
  if (!card) return null
  return (
    <div className="private-card">
      <div className="pl-row">
        <button className="pl-link" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          <LockKeyhole size={15} aria-hidden />
          {expanded ? '收起私人圖卡' : '最近的私人圖卡'} · {Object.keys(card.answers).length} 家
        </button>
        <button className="pl-link" aria-label="刪除私人圖卡" disabled={removing} onClick={remove}>
          <Trash2 size={17} aria-hidden />
        </button>
      </div>
      {expanded && <SavedPoster kind={kind} answers={card.answers} expanded />}
    </div>
  )
}
