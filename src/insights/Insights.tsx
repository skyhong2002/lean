import { useState, type KeyboardEvent } from 'react'
import { useMedia } from '../live'
import { Articles } from './Articles'
import { Channels } from './Channels'
import { Origins } from './Origins'
import { Traffic } from './Traffic'
import './insights.css'

const tabs = [
  { id: 'articles', label: '新聞文章', Panel: Articles },
  { id: 'channels', label: '頻道與影片', Panel: Channels },
  { id: 'traffic', label: '網站流量', Panel: Traffic },
]

export function Insights() {
  const { media } = useMedia()
  const [active, setActive] = useState(0)

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break
      case 'ArrowRight': next = index === last ? 0 : index + 1; break
      case 'Home': next = 0; break
      case 'End': next = last; break
      default: return
    }
    event.preventDefault()
    setActive(next)
    document.getElementById('tab-' + tabs[next].id)?.focus()
  }

  return <main className="flow insights">
    <h1>媒體規模與認知</h1>
    <p>文章篇數、影片觀看次數與網站造訪次數分開計算。這些數字不能相加，也無法推論媒體控制力或民意。</p>
    <div className="insights-grid">
      <div>
        <div role="tablist" aria-label="媒體規模指標">
          {tabs.map(({ id, label }, index) => (
            <button key={id} type="button" role="tab" id={'tab-' + id} aria-controls={'panel-' + id}
              aria-selected={active === index} tabIndex={active === index ? 0 : -1}
              onClick={() => setActive(index)} onKeyDown={event => move(event, index)}>{label}</button>
          ))}
        </div>
        {tabs.map(({ id, Panel }, index) => (
          <div key={id} role="tabpanel" id={'panel-' + id} aria-labelledby={'tab-' + id}
            tabIndex={0} hidden={active !== index}>
            <Panel />
          </div>
        ))}
      </div>
      <aside className="flow-panel" aria-labelledby="insights-distribution">
        <h2 id="insights-distribution">群體認知分布</h2>
        <p>作答回顧 28 天，文章統計涵蓋近 24 小時，網站流量則按月估算。目前沒有期間與收錄範圍都相符的資料可供對照。</p>
        <p>{media.length ? `本期作答名單共 ${media.length} 家媒體。` : '目前無法取得作答名單。'}同一品牌即使有多個頻道，也只算一家。</p>
        <p>一家媒體可有多個標籤，各類家數不能直接相加。缺少資料的項目不計為零。</p>
      </aside>
    </div>
    <Origins />
  </main>
}
