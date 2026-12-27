import { useState } from 'react'
import { ArrowRight, ChartColumn, Files, ListChecks, Newspaper, PencilLine, Share2, Users } from 'lucide-react'
import { entryUrl } from './exportData'
import { HomeResults } from './community/HomeResults'
import { usePublic } from './community/usePublic'
import { Headlines, EventStrip, NewsProvider } from './news/Headlines'
import { useMedia } from './live'
import type { Page } from './Method'
import './home.css'

const clock = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const count = (n?:number) => n == null ? '—' : n.toLocaleString('zh-TW')
function Invite() {
  const [message,setMessage] = useState('')
  const url = entryUrl(location.href)
  if (!url) return null
  async function invite() {
    setMessage('')
    if (navigator.share) {
      try { await navigator.share({title:'Lean',text:'你眼中的媒體，常出現哪些觀點？',url}); return }
      catch (e) { if (e instanceof Error && e.name==='AbortError') return }
    }
    try { await navigator.clipboard.writeText(url); setMessage('已複製看板連結，不含回答。') }
    catch { setMessage(url) }
  }
  return <div className="dash-invite">
    <button className="btn" onClick={invite}><Share2 size={16}/>分享看板</button>
    {message && <span role="status" onClick={()=>setMessage('')}>{message}</span>}
  </div>
}

export function Home({onExplore,onRound}:{onRound:(ids:string[])=>void; onExplore:(page:Page,detail?:string)=>void}) {
  const {media,data,live,error} = useMedia()
  const publication = usePublic()
  const web = location.protocol!=='file:'
  const stats = [
    {label:'近 24 小時收錄',unit:'篇',value:data?.last24h,icon:Files},
    {label:'24 小時發稿媒體',unit:'家',value:data?.publishingMedia24h,icon:Newspaper},
    {label:'觀察名單',unit:'家',value:media.length || undefined,icon:ListChecks},
    {label:'最新公開分布',unit:'家',value:publication.selected ? publication.reports.filter(r=>!data?.ranking || media.some(m=>m.id===r.id)).length : undefined,icon:Users},
  ]
  return <NewsProvider><main className="lean-home">
    <div className="dash-title">
      <div>
        <h1>媒體即時看板</h1>
        <span className="dash-time" data-live={!!data}><i/>{data ? <time dateTime={data.generatedAt}>台北 {clock.format(new Date(data.generatedAt))} 更新</time>
          : !live?'離線名單':error?'即時資料中斷':'更新中…'}</span>
      </div>
      <div className="dash-actions">
        <Invite/>
        <button className="btn btn-primary" onClick={()=>onExplore('contribute')}><PencilLine size={16}/>貢獻觀察</button>
      </div>
    </div>
    <div className="dash-stats">
      {stats.map(({label,unit,value,icon:Icon})=><div key={label}>
        <span><Icon size={16}/>{label}</span><strong>{count(value)}</strong><small>{unit}</small>
      </div>)}
    </div>
    <div className="dash-source">{live && <>前兩項為<a href="https://tag.observe.tw/" target="_blank" rel="noreferrer">新文易數</a>全站統計。</>}{data?.ranking && <button type="button" className="dash-link" onClick={()=>onExplore('insights')}>新聞前 30 名 · 文章與頻道對照 →</button>}<a href="#method">資料與計算說明</a></div>
    <div className="dash-lead">
      <HomeResults onRound={onRound} publication={publication} onMore={id=>onExplore('public',id)}/>
      <div className="dash-side">
        {live && <Headlines compact onMore={()=>onExplore('topics')}/>}
        {web && <button className="dash-card dash-route" onClick={()=>onExplore('public')}>
          <Users size={20}/>比較兩家媒體的讀者觀察 <ArrowRight size={16}/>
        </button>}
        <button className="dash-card dash-route" onClick={()=>onExplore('insights')}>
          <ChartColumn size={20}/>媒體規模與認知 <ArrowRight size={16}/>
        </button>
      </div>
    </div>
    {live && <EventStrip onMore={()=>onExplore('topics')}/>}
  </main></NewsProvider>
}
