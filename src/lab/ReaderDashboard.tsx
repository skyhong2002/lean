import { useState } from 'react'
import { Search } from 'lucide-react'
import { Wordmark } from '../art/Art'
import { MediaMark } from '../art/MediaMark'
import { useMedia } from '../live'
import type { Outlet } from './model'

const edition = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

type Picker = { all: Outlet[]; onPick: (id: string) => void }
function showPair() {
  const panel = document.getElementById('reader-pair')
  panel?.focus({ preventScroll: true })
  panel?.scrollIntoView({ block: 'nearest' })
}

// Like 新文易數’s masthead, with publishers in place of trending keywords.
// Size follows recent article volume, never reader responses or political labels.
export function Masthead({ all, onPick }: Picker) {
  const { data } = useMedia()
  if (!data) return null
  const ranked = all.filter(m => m.count && m.count > 0).sort((a,b) => b.count! - a.count!).slice(0,16)
  const caption = <>
    <span>同一家媒體，讀者怎麼看？</span>
    <time dateTime={data.generatedAt}>{edition.format(new Date(data.generatedAt))} 更新</time>
  </>
  return <>
    <div className="phone-edition">{caption}</div>
    <div id="lean-masthead" aria-label="近 24 小時收錄量較多的媒體" role="group">
      <div className="edition">
        <span aria-label="Lean" role="img"><Wordmark /></span>
        {caption}
        <a href="#map">收錄排行 →</a>
      </div>
      {[0,1].map(side => <div key={side} className="outlet-cloud">
        {ranked.filter((_,i) => i%2===side).map(m =>
          <button key={m.id} type="button"
            aria-label={`比較${m.name}，近 24 小時收錄 ${m.count} 篇`}
            title={m.name+' · '+m.count+' 篇'}
            style={{fontSize: (26 + 36 * Math.sqrt(m.count! / ranked[0].count!))+'px'}}
            onClick={()=>{onPick(m.id); showPair()}}>
            <MediaMark media={m} />
            <span>{m.name}</span>
          </button>)}
      </div>)}
    </div>
  </>
}

export function OutletRanking({ all, first, second, onPick }: Picker & {first: string; second: string}) {
  const {data} = useMedia()
  const ranking = data?.ranking
  const [filter, search] = useState('')
  const [expanded, expand] = useState(false)
  const term = filter.trim().toLowerCase()
  const matches = all.filter(m=>[m.name,...m.aliases].some(s=>s.toLowerCase().includes(term)))
  const peak = Math.max(1,...all.map(m=>m.count ?? 0))
  return <aside className="reader-ranking" aria-label="挑選第二家媒體">
    <div className="reader-heading">
      <h2>媒體排行</h2>
      {ranking && <a href="#sources">完整排行 →</a>}
    </div>
    <p>{ranking && `${ranking.month.slice(0,4)} 年 ${Number(ranking.month.slice(4))} 月台灣流量排序`}</p>
    <div className="finder">
      <Search />
      <input type="search" aria-label="搜尋媒體" placeholder="搜尋媒體，替換第二家" value={filter}
        onChange={e=>search(e.target.value)}/>
    </div>
    <div className="rows">
      {!matches.length && <p>找不到符合的媒體。</p>}
      {matches.slice(0, expanded || term ? undefined : 10).map(m => {
        const site = ranking?.sites.find(s=>s.tagId===m.id)
        return <button key={m.id} type="button" disabled={m.id===first} aria-pressed={m.id===second}
          onClick={()=>{onPick(m.id); showPair()}}>
          {site && <span className="rank-number">{String(site.rank).padStart(2,'0')}</span>}
          <MediaMark media={m} />
          <span className="rank-name">{m.name}
            <small>{m.count === null ? '篇數暫缺' : '24 小時 '+m.count.toLocaleString('zh-TW')+' 篇'}</small>
          </span>
          <span className="rank-meter" aria-hidden="true">
            {m.count !== null && <i style={{width: (m.count/peak*100)+'%'}} />}
          </span>
        </button>
      })}
    </div>
    {all.length>10 && !term && <button className="show-ranking" type="button" aria-expanded={expanded}
      onClick={()=>expand(!expanded)}>{expanded ? '收起名單' : '顯示全部 '+all.length+' 家'}</button>}
  </aside>
}
