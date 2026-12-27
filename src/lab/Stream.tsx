import { useEffect, useState } from 'react'
import type { Report } from '../community/types'
import type { Choice } from '../model'

export function useReaders() {
  const [reports, set] = useState<Pick<Report, 'id' | 'total' | 'counts'>[]>([])
  const [state, status] = useState('連線中…')
  useEffect(() => {
    let retry: number | undefined
    let events: EventSource
    function connect() {
      events = new EventSource('/api/readers')
      events.onmessage = (e) => {
        const values = JSON.parse(e.data)
        set(values)
        status(values.length ? '即時連線中' : '還沒有人送出觀察')
      }
      events.onerror = () => {
        set([])
        status('連線中斷，正在重新連線…')
        // HTTP 429 and 503 close the stream permanently. For network
        // interruptions EventSource already retries the connection itself.
        if (events.readyState === EventSource.CLOSED) retry = window.setTimeout(connect, 5000)
      }
    }
    connect()
    return () => {
      clearTimeout(retry)
      events.onerror = null
      events.close()
    }
  }, [])
  return { reports, state }
}

const key = 'lean.realtime.receipt.v1'
async function receipt(create: boolean) {
  function get() {
    let token = localStorage.getItem(key)
    if (!token && create) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
        v.toString(16).padStart(2, '0'),
      ).join('')
      localStorage.setItem(key, token)
    }
    return token
  }
  return navigator.locks ? navigator.locks.request(key, get) : get()
}

export function Submit({
  id,
  choices,
  withdrawOnly,
  back,
}: {
  id: string
  choices?: readonly Choice[]
  withdrawOnly?: boolean
  back: (message: string, removed?: boolean) => void
}) {
  const [busy, pending] = useState(false)
  const [current, show] = useState<boolean>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      try {
        const token = await receipt(false)
        if (controller.signal.aborted) return
        if (!token) return show(false)
        const result = await fetch('/api/readers/current', {
          headers: { 'X-Lean-Receipt': token, 'X-Lean-Outlet': id },
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        if (!result.ok) throw Error()
        const data = await result.json()
        if (!controller.signal.aborted) show(data.current === true)
      } catch {
        if (!controller.signal.aborted) warn('無法確認先前回覆，請重試。')
      }
    }
    void check()
    return () => controller.abort()
  }, [id, attempt])
  const [error, warn] = useState('')
  async function send(remove: boolean) {
    pending(true)
    try {
      const token = await receipt(!remove)
      if (!token) return warn('此瀏覽器沒有可以撤回的憑證。')
      const result = await fetch('/api/readers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, choices: remove ? null : choices, consent: !remove, receipt: token }),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      if (!result.ok) throw Error()
      back(remove ? '已移除此瀏覽器對這家的回覆。' : '已計入即時分布。', remove)
    } catch {
      warn('無法確認結果，請檢查連線和瀏覽器儲存權限，再試一次。')
    } finally {
      pending(false)
    }
  }
  return (
    <>
      {withdrawOnly ? <p role="status">{error ? '' : current === undefined ? '查詢中…' : current ? '可撤回這家媒體的觀察。' : '此瀏覽器沒有可撤回的回覆。'}</p> : <p>
        送出後，所有人都能立即看到這家媒體的統計。人數少時，別人可能從變化猜到你的答案。回覆只存於伺服器記憶體，最長 28 天，服務重啟即清空。可在同一瀏覽器修改或撤回，清除網站資料後就無法撤回。
      </p>}
      <div className="actions">
        {!withdrawOnly && <button className="primary" disabled={busy || !choices?.length} onClick={() => send(false)}>
          送出並更新統計
        </button>}
        {current && (
          <button disabled={busy} onClick={() => send(true)}>
            撤回這家的回覆
          </button>
        )}
        <button disabled={busy} onClick={() => back(withdrawOnly ? '' : '只在本頁標記，未送出。')}>
          {withdrawOnly ? '關閉' : '只留在本頁'}
        </button>
      </div>
      <p role="alert">
        {error}
        {error && (
          <button
            onClick={() => {
              warn('')
              retry((n) => n + 1)
            }}
          >
            重查回覆
          </button>
        )}
      </p>
    </>
  )
}
