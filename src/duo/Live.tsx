import { useEffect, useState } from 'react'
import { Radio } from 'lucide-react'
import { observationPeriod, type Media } from '../model'
import { labels, type Ratings } from './scale'
import { Logo } from './Logo'

const key = 'lean.duo.v1.receipt'
function receipt() {
  const existing = localStorage.getItem(key)
  if (existing) return existing
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const value = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(key, value)
  return value
}
type Report = { id: string; period: string; counts: number[] }
type Props = { item: Media; period: string; answer: Ratings[string]; edit: () => void; pick: () => void }

export function Live({ item, period, answer, edit, pick }: Props) {
  const [reports, show] = useState<Report[]>()
  const [state, notify] = useState('正在連線')
  const [mine, setMine] = useState<boolean>()
  const [sending, send] = useState(false)
  const [message, tell] = useState('')
  const [attempt, retry] = useState(0)
  const [agree, consent] = useState(false)
  const { id, name } = item
  const [expired, setExpired] = useState(period !== observationPeriod())
  useEffect(() => {
    function checkDate() {
      setExpired(period !== observationPeriod())
    }
    const midnight = Date.parse(period.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00') + 86400000
    const timer = window.setTimeout(checkDate, Math.max(0, midnight - Date.now() + 1))
    document.addEventListener('visibilitychange', checkDate)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkDate)
    }
  }, [period])
  useEffect(() => {
    const events = new EventSource('/api/readers')
    events.onmessage = (e) => {
      show(JSON.parse(e.data))
      notify('即時連線中')
    }
    events.onerror = () => {
      show(undefined)
      notify('連線中斷，暫停顯示')
    }
    return () => events.close()
  }, [attempt])
  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      try {
        const token = localStorage.getItem(key)
        if (!token) return setMine(false)
        const res = await fetch('/api/readers/current', {
          headers: { 'X-Lean-Receipt': token, 'X-Lean-Outlet': id },
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        if (!res.ok) throw Error()
        const data = await res.json()
        if (!controller.signal.aborted) setMine(data.current === true)
      } catch {
        if (!controller.signal.aborted) tell('無法確認先前回覆，請檢查連線與瀏覽器儲存權限。')
      }
    }
    void check()
    return () => controller.abort()
  }, [id, attempt])
  const counts = reports?.find((row) => row.period === period && row.id === id)?.counts ?? [0, 0, 0, 0, 0]
  const total = counts.reduce((n, k) => n + k, 0)
  async function submit(remove: boolean) {
    send(true)
    tell('')
    try {
      const token = remove
        ? localStorage.getItem(key)
        : navigator.locks
          ? await navigator.locks.request(key, receipt)
          : receipt()
      if (!token) throw Error()
      const res = await fetch('/api/readers', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          period,
          point: remove ? null : answer,
          consent: !remove && agree,
          receipt: token,
        }),
      })
      if (!res.ok) throw Error()
      setMine(!remove)
      consent(false)
      tell(remove ? '已撤回。你的本頁草稿仍保留。' : '已計入本期分布。改答後，請再確認一次更新。')
    } catch {
      setMine(undefined)
      tell(
        period !== observationPeriod()
          ? '已跨日，請先保留圖卡，再重新開啟新一輪。仍可撤回。'
          : '無法確認送出結果。請重新連線查詢，再決定是否重試。',
      )
    } finally {
      send(false)
    }
  }
  return (
    <section className="live">
      <div className="line">
        <Radio size={17} />
        <small>{state} · 僅限這個私人試玩空間</small>
      </div>
      <button className="pl-pick" disabled={sending} onClick={pick}>
        <Logo media={item} size={40} />
        <b>{name}</b>
        <small>換一家 ›</small>
      </button>
      <h2>{!reports ? '等待資料' : total ? '這一期有 ' + total + ' 份觀察' : '還沒有人填這一家'}</h2>
      {expired && (
        <p role="alert">台北已跨日。這裡保留原期草稿，仍能撤回。請先儲存圖卡，再重整開始今天的觀察。</p>
      )}
      <p className="pl-muted">{period} · 每家單選，僅代表自願參與者。</p>
      {reports &&
        labels.map((label, i) => (
          <div key={label} className="bar" data-own={answer === i}>
            <span>{label}</span>
            <div>
              <i style={{ width: (total ? (counts[i] * 100) / total : 0) + '%' }} />
            </div>
            <b>{counts[i]}</b>
          </div>
        ))}
      <div className="line spread">
        <b>我的草稿　{typeof answer === 'number' ? labels[answer] : '尚未作答'}</b>
        <button className="pl-link" disabled={sending} onClick={edit}>
          {typeof answer === 'number' ? '改答' : '我來填'}
        </button>
      </div>
      <p>
        送出這一家的刻度、代碼、期間和隨機憑證。第一份立即顯示，小樣本可能透露你的回答。只留在試玩服務記憶體，最長
        28 天，重啟即清空。
      </p>
      <p>再次送出會取代同一瀏覽器上次的回答，包含前一期。清除瀏覽器資料後無法撤回。</p>
      {typeof answer === 'number' && (
        <label className="check">
          <input
            type="checkbox"
            checked={agree}
            disabled={sending}
            onChange={(e) => consent(e.target.checked)}
          />
          我同意把「{name} · {labels[answer]}」計入這一期
        </label>
      )}
      <div className="line">
        {typeof answer === 'number' && (
          <button
            className="pl-btn pl-main"
            disabled={!agree || sending || mine === undefined || !reports || expired}
            onClick={() => submit(false)}
          >
            {mine ? '更新一份' : '送出一份'}
          </button>
        )}
        {mine && (
          <button className="pl-btn" disabled={sending} onClick={() => submit(true)}>
            撤回這家
          </button>
        )}
        <button
          className="pl-link"
          disabled={sending}
          onClick={() => {
            setMine(undefined)
            tell('')
            show(undefined)
            retry((n) => n + 1)
          }}
        >
          重新連線
        </button>
      </div>
      <p role="status">{message}</p>
    </section>
  )
}
