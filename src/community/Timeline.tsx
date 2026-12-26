import type { WindowInfo } from './types'

type TimelineProps = {
  windows: WindowInfo[]
  period: string
  onChange: (period: string) => void
}

const date = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'medium' })
const updated = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short',
})

function discontinuity(current: WindowInfo, other: WindowInfo) {
  const changes = []
  if (current.version !== other.version) changes.push('題意或品牌範圍')
  if (current.recruitment !== other.recruitment) changes.push('招募方式')
  return changes.join('、')
}

export function Timeline({ windows, period, onChange }: TimelineProps) {
  const sorted = [...windows].sort((a, b) => b.period.localeCompare(a.period))
  const index = sorted.findIndex(item => item.period === period)
  const current = sorted[index]
  const previous = current && sorted[index + 1]
  const next = current && sorted[index - 1]
  if (!sorted.length) return null

  return (
    <section className="community-panel">
      <h2>各期觀察結果</h2>
      <div className="community-row">
        <label>觀察期　<select className="btn" value={current?.period ?? ''} onChange={event => onChange(event.target.value)}>
          {!current && <option value="" disabled>請選擇已公布的觀察期</option>}
          {sorted.map(item => <option key={item.period} value={item.period}>{item.period}</option>)}
        </select></label>
        {sorted.length > 1 && <>
          <button type="button" className="btn" disabled={!previous} onClick={() => onChange(previous.period)}>上一期</button>
          <button type="button" className="btn" disabled={!next} onClick={() => onChange(next.period)}>下一期</button>
        </>}
      </div>
      <div aria-live="polite">
        {current ? <>
          <p>填答期　{date.formatRange(new Date(current.start), new Date(current.end))}（臺灣時間）</p>
          <p>最後更新　{updated.format(new Date(current.updatedAt))}（臺灣時間）</p>
          <p>題目與品牌範圍版本　{current.version}　招募方式　{current.recruitment}</p>
          {[previous, next].map((other, i) => {
            const changes = other && discontinuity(current, other)
            return changes && <p key={other.period}><strong>資料不連續</strong>　本期與{i === 0 ? '上一期' : '下一期'}的{changes}不同，請分開解讀。</p>
          })}
        </> : <p>這段觀察期尚無公開結果。</p>}
      </div>
      <p className="community-note">僅列出已公布的結果，缺少資料不代表零份。各期參與者可能不同，分布差異不能解讀為同一批人改變立場。</p>
    </section>
  )
}
