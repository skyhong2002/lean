import { useEffect, useState } from 'react'
import { answerLabels, observationPeriod, summary } from '../model'
import { CHANNELS, VERSION, type BallotProps, type Channel, type Snapshot } from './types'
import { CHANNEL_LABELS } from './Sample'

const prefix = 'lean.community.' + VERSION + '.'

export function readReceipt(period: string) {
  try {
    const value = localStorage.getItem(prefix + period)
    return value && /^[0-9a-f]{64}$/.test(value) ? value : null
  } catch { return null }
}

// A delayed response must not erase another tab's newer submission.
export function forgetReceipt(period:string, receipt:string) {
  if (readReceipt(period) === receipt) localStorage.removeItem(prefix + period)
}

function receiptPeriods() {
  const periods: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      const period = key.slice(prefix.length)
      if (/^\d{4}\/\d\d\/\d\d – \d{4}\/\d\d\/\d\d$/.test(period) && readReceipt(period)) periods.push(period)
    }
  } catch { /* Storage may be disabled. Never send without a durable receipt. */ }
  return periods.sort().reverse()
}

// Persist before sending. Even if the first response is lost, retries use the same receipt.
async function ensureReceipt(period: string) {
  function create() {
    const existing = readReceipt(period)
    if (existing) return existing
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const value = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(prefix + period, value)
    return readReceipt(period)
  }
  try {
    return navigator.locks ? await navigator.locks.request(prefix + period, create) : create()
  } catch { return null }
}

const request: RequestInit = {
  cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
}

// A receipt can outlive both the draft and the tab that submitted it.
async function lookup(period: string, receipt: string) {
  const res = await fetch('/api/community?' + new URLSearchParams({ period }), {
    ...request, headers: { 'X-Lean-Receipt': receipt }, signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error()
  const { current, withdrawn }: Snapshot = await res.json()
  if (withdrawn) return 'withdrawn'
  return current === null ? null : current.revision
}

type Props = BallotProps & { snapshot?: Snapshot; refresh: () => void }

// No ballot or account is needed to withdraw a submission. Look up its
// revision only after the user chooses a receipt and confirms withdrawal.
export function Withdrawals() {
  const [, refresh] = useState(0)
  return <Consent media={[]} answers={{}} period={observationPeriod()} refresh={() => refresh(n => n + 1)} />
}

export function Consent({ answers, media, period, snapshot, refresh }: Props) {
  const current = snapshot?.current
  const active = snapshot?.active === true
  const [selected, setSelected] = useState<Channel | null>(null)
  const [agreement, setAgreement] = useState('')
  const [pending, setPending] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const periods = receiptPeriods()
  const channel = selected ?? current?.channel ?? 'unknown'
  const { answered, skipped } = summary(media, answers)
  const draft = Object.fromEntries([...answered, ...skipped].map(item => [item.id, answers[item.id]]))
  const signature = JSON.stringify([period, draft, channel, current?.revision])
  const checked = agreement === signature
  const open = media.length > 0 && Object.keys(answers).length === Object.keys(draft).length && active && period === observationPeriod()
  const busy = !!pending

  useEffect(() => {
    function changed(event: StorageEvent) {
      if (!event.key || event.key.startsWith(prefix)) {
        setAgreement('')
        setNotice('')
        refresh()
      }
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [refresh])

  async function send(action: 'submit' | 'withdraw', target: string) {
    const submit = action === 'submit'
    if (busy || (submit && (!checked || !open))) return
    if (!submit && !window.confirm('確定撤回 ' + target + ' 的群體統計回答？本頁作答和私人紀錄會保留。')) return
    setPending(submit ? '提交中…' : '撤回中…')
    setNotice('')
    setError('')
    try {
      const receipt = submit && !current ? await ensureReceipt(target) : readReceipt(target)
      if (!receipt) {
        setError('無法取得管理憑證，尚未送出。請確認這個瀏覽器允許網站儲存資料。')
        return
      }
      const revision = submit ? current?.revision ?? 0
        : target === period && current ? current.revision : await lookup(target, receipt)
      if (typeof revision === 'number') {
        const res = await fetch('/api/community', {
          ...request, method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action, period: target, version: VERSION, revision, receipt,
            ...(submit && { consent: true, answers: draft, channel }),
          }),
          signal: AbortSignal.timeout(15000),
        })
        const result = await res.json()
        if (!res.ok) {
          setError(result.error || '未完成，請稍後再試。')
          if (res.status === 409 || res.status === 403) {
            setAgreement('')
            refresh()
          }
          return
        }
        if (result.ok !== true || result.revision !== revision + 1) throw Error()
      }
      // A timed-out first submission could still arrive while the period is open.
      const unresolved = revision === null && target === observationPeriod()
      if (!submit && !unresolved) forgetReceipt(target,receipt)
      setAgreement('')
      setSelected(null)
      if (submit) setNotice(current ? '已更新本期回答。' : '已提交本期回答。')
      else if (unresolved) setNotice('目前查無這份回答。若剛才送件中斷，憑證會保留，請稍後再確認。')
      else setNotice(revision === null ? target + ' 已無可撤回的回答。' : '已撤回 ' + target + ' 的回答。')
      refresh()
    } catch {
      setError('無法確認送件狀態，請檢查網路後再試。用同一個瀏覽器重送不會重複計入。')
    } finally {
      setPending('')
    }
  }

  if (!active && !periods.length && !notice && !error) {
    return snapshot ? null : <p role="status">這個瀏覽器找不到舊版群體統計的撤回憑證。</p>
  }

  return (
    <section className="community-panel opt-in">
      <h2>{snapshot ? '自願參與群體統計' : '舊版群體統計'}</h2>
      {!open ? snapshot && <p>本期未開放提交或更新，仍可撤回已提交的回答。</p>
        : !answered.length && !skipped.length ? <p>有標註或略過的項目後，就能選擇是否提交。</p> : <>
          <p>Lean 用這份回答統計讀者對各家媒體的觀察與樣本來源。每家至少 20 份，通過隱私檢查和人工審核後才公布分布。即使不參加，也可以儲存與分享。</p>
          <details open={answered.length + skipped.length <= 5}>
            <summary>確認本次送出的 {answered.length + skipped.length} 家媒體與回答</summary>
            <dl>{[...answered,...skipped].map(item=><div key={item.id}><dt>{item.name}</dt><dd>{answerLabels(answers[item.id]).join('、') || '略過'}</dd></div>)}</dl>
          </details>
          <p>觀察期　{period}（{VERSION}）</p>
          <p>送出媒體代碼與選項（已答 {answered.length} 家、略過 {skipped.length} 家）、觀察期、題目版本、來源及同意狀態。系統會記錄提交時間，並以隨機憑證管理。不附帳號或引薦網址。</p>
          <p className="community-note">自觀察期末日零時（臺灣時間）起保存 90 天，期間可在本頁撤回。憑證只存在此瀏覽器，共用者也能管理回答。登出、刪除帳號或清除草稿不會撤回。清除網站資料或遺失憑證後，無法用帳號找回或撤回。<a href="https://github.com/skyhong2002/lean/issues/new" target="_blank" rel="noopener noreferrer">聯絡 Lean 維護者</a>時請勿公開個資、憑證或回答。</p>
          <div className="community-row">
            <label>從哪裡得知本站（選填）　<select className="btn" value={channel} disabled={busy}
              onChange={event => { setSelected(event.target.value as Channel); setAgreement('') }}>
              {CHANNELS.map(id => <option key={id} value={id}>{CHANNEL_LABELS[id]}</option>)}
            </select></label>
          </div>
          {current && <p>本期已有一份回答。更新會用這次列出的項目取代整份回答，只計最新一份。</p>}
          <div className="community-row">
            <label><input type="checkbox" checked={checked} disabled={busy}
              onChange={event => setAgreement(event.target.checked ? signature : '')} /> 我同意將這一輪的回答納入群體統計</label>
            <button className="btn btn-primary" type="button" disabled={!checked || busy}
              onClick={() => send('submit', period)}>{current ? '更新回答' : '提交回答'}</button>
          </div>
        </>}
      {periods.length > 0 && <>
        {snapshot && <h3>管理這個瀏覽器的送件</h3>}
        {periods.map(target => <div key={target} className="community-row">
          <span>{target}{target === period && current ? ' · 已提交' : ''}</span>
          <button className="btn" type="button" disabled={busy} aria-label={'撤回回答 ' + target}
            onClick={() => send('withdraw', target)}>撤回回答</button>
        </div>)}
      </>}
      <div role="status">{pending || notice}</div>
      {error && <p className="community-error" role="alert">{error}</p>}
    </section>
  )
}
