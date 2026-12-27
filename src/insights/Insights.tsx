import { useState, type KeyboardEvent } from 'react'
import { Globe, Newspaper, TvMinimalPlay } from 'lucide-react'
import { useMedia } from '../live'
import { Pulse } from '../community/PublicBoard'
import { Articles } from './Articles'
import { Channels } from './Channels'
import { Origins } from './Origins'
import { Traffic } from './Traffic'
import './insights.css'

const tabs = [
  { id: 'traffic', label: '來源對照', Icon: Globe, Panel: Traffic },
  { id: 'articles', label: '新聞文章', Icon: Newspaper, Panel: Articles },
  { id: 'channels', label: '頻道與影片', Icon: TvMinimalPlay, Panel: Channels },
]

type Props = {
  onMedia?: (id: string) => void
  onPublic?: (id: string) => void
}

export function Insights({onMedia, onPublic}: Props) {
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
    <p>{media.length ? `本期作答名單共 ${media.length} 家媒體。` : '目前無法取得作答名單。'}作答回顧 28 天。篇數、觀看次數和造訪次數分開統計，無法推論讀者立場。</p>
    <div className="insights-grid">
      <div className="flow-panel">
        <div role="tablist" aria-label="媒體規模指標">
          {tabs.map(({ id, label, Icon }, index) => (
            <button key={id} type="button" role="tab" id={'tab-' + id} aria-controls={'panel-' + id}
              aria-selected={active === index} tabIndex={active === index ? 0 : -1}
              onClick={() => setActive(index)} onKeyDown={event => move(event, index)}>
              <Icon size={17} aria-hidden="true"/>{label}
            </button>
          ))}
        </div>
        {tabs.map(({ id, Panel }, index) => (
          <div key={id} role="tabpanel" id={'panel-' + id} aria-labelledby={'tab-' + id}
            tabIndex={0} hidden={active !== index}>
            <Panel onMedia={onMedia} />
          </div>
        ))}
      </div>
      {onMedia && onPublic && <aside aria-label="群體認知分布">
        <Pulse onMedia={onMedia} onMore={onPublic}/>
        <p>讀者的觀察與發稿量分開看。兩者的期間和樣本不同，不能用文章篇數替任何一票加權。</p>
      </aside>}
    </div>
    <Origins />
  </main>
}
