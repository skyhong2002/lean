import { useEffect, useRef, useState } from 'react'
import { ALL_MEDIA } from '../catalog'
import type { Media } from '../model'

const key = 'lean.realtime.receipt.v1'
const request: RequestInit = {
  credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
}

function receipt() {
  try {
    const value = localStorage.getItem(key)
    return value && /^[0-9a-f]{64}$/.test(value) ? value : null
  } catch { return null }
}

// The first public frame lists every outlet with at least one live answer.
// Read it once without a cookie or receipt, then close the stream.
async function activeOutlets(signal: AbortSignal) {
  const response = await fetch('/api/readers', {
    ...request, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok || !response.body) throw Error()
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    let frame = ''
    while (!frame.includes('\n\n')) {
      const { value, done } = await reader.read()
      if (done || frame.length > 65536) throw Error()
      frame += value
    }
    const rows: { id: string }[] = JSON.parse(frame.split('\n\n')[0].replace(/^data: /, ''))
    const ids = new Set(rows.map(row => row.id))
    return ALL_MEDIA.filter(m => ids.has(m.id))
  } finally {
    await reader.cancel()
  }
}

export function ReaderWithdrawals() {
  const [token, setToken] = useState(receipt)
  useEffect(() => {
    function changed() { setToken(receipt()) }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  return token && <ReaderRecords key={token} token={token} />
}

function ReaderRecords({ token }: { token: string }) {
  const [selected, select] = useState('')
  const [matches, show] = useState<Media[]>([])
  const [notice, announce] = useState('')
  const [busy, setBusy] = useState<'checking' | 'withdrawing'>()
  const check = useRef<AbortController | null>(null)
  const next = useRef(0)
  useEffect(() => () => check.current?.abort(), [])

  async function lookup() {
    const controller = new AbortController()
    check.current = controller
    const { signal } = controller
    setBusy('checking')
    show([])
    announce('查詢中…')
    try {
      const outlets = selected ? ALL_MEDIA.filter(m => m.id === selected) : await activeOutlets(signal)
      let found = 0
      for (const outlet of outlets) {
        // Stay below the reader service's two requests per second limit.
        const delay = next.current - performance.now()
        if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
        signal.throwIfAborted()
        if (receipt() !== token) throw Error()
        next.current = performance.now() + 600
        const response = await fetch('/api/readers/current', {
          ...request, headers: { 'X-Lean-Receipt': token, 'X-Lean-Outlet': outlet.id },
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) throw Error()
        const { current } = await response.json()
        if (typeof current !== 'boolean') throw Error()
        if (current) {
          found++
          show(prev => [...prev, outlet])
        }
      }
      announce(found ? '可撤回 ' + found + ' 家媒體的觀察。' : '查無可撤回的即時觀察。')
    } catch {
      announce(signal.aborted ? '已停止查詢。' : '未能完成查詢，請稍後重試或改選單家媒體。')
    } finally {
      setBusy(undefined)
    }
  }

  async function withdraw(outlet: Media) {
    if (!window.confirm('確定撤回對「' + outlet.name + '」的舊版即時觀察？')) return
    setBusy('withdrawing')
    announce('撤回中…')
    try {
      if (receipt() !== token) throw Error()
      const response = await fetch('/api/readers', {
        ...request, method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: outlet.id, receipt: token, choices: null, consent: false }),
        signal: AbortSignal.timeout(8000),
      })
      if (response.status !== 204) throw Error()
      // Other outlets use this same receipt.
      show(prev => prev.filter(m => m.id !== outlet.id))
      announce('已撤回對「' + outlet.name + '」的即時觀察。')
    } catch {
      announce('無法確認撤回結果，請重新查詢。')
    } finally {
      setBusy(undefined)
    }
  }

  return <section className="community-panel opt-in">
    <h2>舊版即時觀察</h2>
    <p>每家媒體的回覆最多保留 28 天，服務重啟就會清除。</p>
    <div className="community-row">
      <select className="btn" aria-label="查詢媒體（含榜外）" value={selected} disabled={!!busy}
        onChange={e => { select(e.target.value); show([]); announce('') }}>
        <option value="">全部媒體</option>
        {ALL_MEDIA.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {busy === 'checking'
        ? <button className="btn" type="button" onClick={() => check.current?.abort()}>停止查詢</button>
        : <button className="btn" type="button" disabled={!!busy} onClick={lookup}>查詢即時觀察</button>}
    </div>
    <p role="status">{notice}</p>
    {matches.map(m => <div className="community-row" key={m.id}>
      {m.name}
      <button className="btn" type="button" disabled={!!busy} aria-label={'撤回' + m.name + '的即時觀察'}
        onClick={() => withdraw(m)}>撤回觀察</button>
    </div>)}
  </section>
}
