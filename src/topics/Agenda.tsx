import { useEffect, useReducer, useState } from 'react'

export type AgendaItem = {
  id: string
  version: number
  subject: string
  opensAt: number
  closesAt: number
  publishedAt: number
  status: 'published' | 'withdrawn' | 'pending'
  activity24h: number | null
}

const taipei = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
})

function activity({ activity24h }: AgendaItem) {
  return activity24h !== null && Number.isSafeInteger(activity24h) && activity24h >= 0 ? activity24h : -1
}

// The parent provides one current revision per topic, with releasable counts only.
export function agendaRows(items: readonly AgendaItem[], now: number, popular: boolean) {
  let next = Infinity
  const rows = items.filter(({ id, version, subject, status, opensAt, closesAt, publishedAt }) => {
    if (status !== 'published' || !id.trim() || !subject.trim() || !Number.isSafeInteger(version) || version < 1 ||
      ![opensAt, closesAt, publishedAt].every(t => Number.isSafeInteger(t) && Number.isFinite(+new Date(t)))) return false
    const start = Math.max(publishedAt, opensAt)
    if (start >= closesAt || closesAt <= now) return false
    next = Math.min(next, now < start ? start : closesAt)
    return start <= now
  })
  rows.sort((a, b) => (popular && activity(b) - activity(a)) || b.publishedAt - a.publishedAt || a.id.localeCompare(b.id))
  return { rows, next }
}

type Props = { items: readonly AgendaItem[], onChoose: (id: string) => void }

export function Agenda({ items, onChoose }: Props) {
  const [popular, setPopular] = useState(false)
  const [tick, refresh] = useReducer((n: number) => n + 1, 0)
  const { rows, next } = agendaRows(items, Date.now(), popular)
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(refresh, Math.min(next - Date.now(), 2_147_483_647))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [next, tick])

  if (!rows.length) return <p role="status">目前沒有開放作答的議題。</p>
  return <section>
    <h3>進行中的投票</h3>
    <div role="group" aria-label="議題排序">
      <button type="button" className="btn" aria-pressed={!popular} onClick={() => setPopular(false)}>最新</button>{' '}
      <button type="button" className="btn" aria-pressed={popular} onClick={() => setPopular(true)}>熱門</button>
    </div>
    <p>熱門依過去 24 小時的作答數由多到少排列，與支持比例無關。同分時新題優先，缺少資料的議題排在最後。</p>
    {rows.every(item => activity(item) < 0) && <p role="status">目前沒有熱門排序資料，依發布時間列出。</p>}
    <ul>
      {rows.map(({ subject, id, version, opensAt, publishedAt, closesAt }) =>
        <li key={id + ':' + version}>
          <strong>{subject}</strong>
          <p>發布於 <time dateTime={new Date(publishedAt).toISOString()}>{taipei.format(publishedAt)}</time>，
            <time dateTime={new Date(closesAt).toISOString()}>{taipei.format(closesAt)}</time> 截止（臺灣時間）</p>
          <button type="button" className="btn" onClick={() => {
            const now = Date.now()
            if (publishedAt <= now && opensAt <= now && now < closesAt) onChoose(id)
            else refresh()
          }}>查看背景並作答<span className="sr-only">：{subject}</span></button>
        </li>)}
    </ul>
  </section>
}
