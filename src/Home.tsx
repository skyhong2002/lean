import { useEffect, useState } from 'react'
import { Activity, ArrowRight, ChartColumn, ChevronLeft, ChevronRight, CircleCheck, Files, Heart, Layers, ListChecks, Newspaper, PencilLine, Search, Share2, Users } from 'lucide-react'
import { entryUrl } from './exportData'
import { MediaMark } from './art/MediaMark'
import { filterMedia } from './expressions/useMediaList'
import { Pulse } from './community/PublicBoard'
import { Headlines, EventStrip, NewsProvider } from './news/Headlines'
import { DirectoryStatus, useMedia } from './live'
import { OPTIONS, summary, type Answers, type Choice, type Media } from './model'
import type { Page } from './Method'
import './home.css'

type HomeProps = {
  period: string
  answers: Answers
  signedIn: boolean
  online: boolean
  onStart: () => void
  onMedia: (id:string) => void
  onChange: (id:string, choice:Choice) => void
  onResults: () => void
  onAccount: () => void
  onHistory: () => void
  onExplore: (page:Page, detail?:string)=>void
}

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

function QuickRow({media:item,answers,onMedia,onChange,volume,max}:Pick<HomeProps,'answers'|'onMedia'|'onChange'> & {
  media:Media;volume?:number|null;max:number
}) {
  const choices = answers[item.id] ?? []
  const other = OPTIONS.slice(4).find(o=>choices.includes(o.id))
  return <li>
    <div>
      <button className="dash-name" onClick={()=>onMedia(item.id)} title={'詳細標註 '+item.name}>
        <MediaMark media={item}/><span>{item.name}</span>
        {choices.length>0 && <CircleCheck size={15} aria-label={other?.id==='skip'?'已略過':'已回答'}/>}
      </button>
      <details className="dash-scope"><summary>收錄範圍</summary>{item.scope}</details>
    </div>
    <span className="dash-volume" title="新文易數近 24 小時收錄篇數">
      {volume!=null && <i aria-hidden="true"><b style={{width:volume/max*100+'%'}}/></i>}
      {volume==null?'—':count(volume)}<span className="dash-unit"> 篇</span>
    </span>
    <div className="dash-picks" role="group" aria-label={item.name+' 的報導觀點'}>
      {OPTIONS.slice(0,4).map(({id,label,description})=>
        <label key={id} title={description} data-direction={id}>
          <input type="checkbox" aria-label={item.name+' '+label} checked={choices.includes(id)} onChange={()=>onChange(item.id,id)}/>
          <i aria-hidden="true"/>{label}
        </label>)}
      <select aria-label={item.name+' 其他情況'} value={other?.id ?? ''}
        onChange={event=>{
          const value=event.target.value
          if (value || other) onChange(item.id,(value || other?.id) as Choice)
        }}>
        <option value="">{other?'清除選擇':'其他情況'}</option>
        {OPTIONS.slice(4).map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </div>
  </li>
}

function Scoreboard({period,answers,onChange,onMedia,onResults,onExplore}:HomeProps) {
  const {media,data} = useMedia()
  const [search,setSearch] = useState('')
  const [page,setPage] = useState(0)
  const [filter,setFilter] = useState('all')
  const [matching,setMatching] = useState<Answers>({})
  // Freeze the order and filter membership while people are checking multiple boxes.
  const [order,setOrder] = useState<string[]>([])
  useEffect(()=>{
    if (data && !order.length) setOrder([...data.media].sort((a,b)=>(b.last24h ?? -1)-(a.last24h ?? -1)).map(m=>m.id))
  },[data,order.length])
  const list = filterMedia(media,search).filter(m=>filter==='all' || (filter==='done')===!!matching[m.id]?.length)
  if(order.length) {
    const rank=new Map(order.map((id,i)=>[id,i]))
    list.sort((a,b)=>(rank.get(a.id) ?? order.length)-(rank.get(b.id) ?? order.length))
  }
  const [pageSize] = useState(()=>window.matchMedia('(max-width:660px)').matches && location.protocol!=='file:' ? 5 : 8)
  const perPage = media.length<=8 ? 8 : pageSize
  const pages = Math.ceil(list.length/perPage)
  const current = Math.max(0,Math.min(page,pages-1))
  const start = current*perPage
  const volumes = new Map(data?.media.map(row=>[row.id,row.last24h]))
  const max = Math.max(1,...Array.from(volumes.values(),v=>v ?? 0))
  const {answered,skipped} = summary(media,answers)
  return <section className="dash-card dash-panel">
    <div className="dash-top">
      <h2><PencilLine size={19}/>標註媒體立場</h2>
      <span>{period}</span>
    </div>
    <p className="dash-question">近 28 天的台灣政治報導中，你常看到哪些觀點？<small>方向可複選，選「其他情況」會取代原選項。</small></p>
    <div className="dash-filter">
      <label><Search size={16}/><input aria-label="搜尋媒體或簡稱" type="search" value={search} placeholder="搜尋媒體或簡稱" onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
      <select aria-label="依標註進度篩選" value={filter} onChange={e=>{setFilter(e.target.value);setMatching(answers);setPage(0)}}>
        <option value="all">全部媒體</option><option value="todo">未標註</option><option value="done">已答或略過</option>
      </select>
    </div>
    {filter!=='all' && <p className="dash-question"><small>保留篩選時的名單，方便複選或改答。</small> <button className="dash-link" onClick={()=>{setMatching(answers);setPage(0)}}>更新篩選</button></p>}
    {!media.length ? <DirectoryStatus/> : <>
      <div className="dash-head" aria-hidden="true"><span>媒體名稱</span><span>24 小時收錄</span><span>我的觀察</span></div>
      <div role="region" aria-label="從熟悉的媒體開始">
        <ul className="home-stations">{list.slice(start,start+perPage).map(m=>
          <QuickRow key={m.id} media={m} volume={volumes.get(m.id)} max={max} answers={answers} onChange={onChange} onMedia={onMedia}/>
        )}</ul>
        {!list.length && <p className="dash-empty" role="status">沒有符合的媒體，請調整搜尋或篩選條件。</p>}
      </div>
      <div className="dash-pager">
        <span role="status">{list.length ? (start+1)+'–'+Math.min(start+perPage,list.length)+' / ' : ''}{list.length} 家</span>
        {pages>1 && <>
          <button aria-label="上一頁媒體" disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft size={18}/></button>
          <button aria-label="下一頁媒體" disabled={current+1>=pages} onClick={()=>setPage(current+1)}><ChevronRight size={18}/></button>
        </>}
        <button className="dash-link" onClick={()=>onExplore('insights')}>媒體規模與認知 <ArrowRight size={15}/></button>
      </div>
    </>}
    <div className="dash-review">
      <div><strong>已答 {answered.length} 家　略過 {skipped.length} 家</strong><p>{location.protocol==='file:'?'本頁離線標註，不會送出。':'只填熟悉的媒體即可。確認同意後才會送出。'}</p></div>
      <button className="btn btn-primary" onClick={onResults}>{location.protocol==='file:' ? '檢查回答' : '檢查與提交'} <ArrowRight size={16}/></button>
    </div>
  </section>
}

export function Home(props:HomeProps) {
  const {answers,onStart,onExplore,onMedia,onHistory,onAccount,online,signedIn} = props
  const {media,data,live,error} = useMedia()
  const {answered,pending,groups} = summary(media,answers)
  const n=answered.length
  const web=location.protocol!=='file:'
  const stats = [
    {label:'近 24 小時收錄',unit:'篇',value:data?.last24h,icon:Files},
    {label:'24 小時發稿媒體',unit:'家',value:data?.publishingMedia24h,icon:Newspaper},
    {label:'可標註媒體',unit:'家',value:media.length || undefined,icon:ListChecks},
    {label:'我已標註',unit:'家',value:n,icon:PencilLine},
  ]
  return <NewsProvider><main className="lean-home">
    <div className="dash-title">
      <div>
        <h1>媒體即時看板</h1>
        <span className="dash-time" data-live={!!data}><i/>{data ? <time dateTime={data.generatedAt}>台北 {clock.format(new Date(data.generatedAt))} 更新</time>
          : !live?'離線名單':error?'即時資料中斷':'更新中…'}</span>
      </div>
      <div className="dash-actions">
        {n>0 ? <button className="btn" onClick={()=>onExplore('share')}><Share2 size={16}/>分享圖卡</button> : <Invite/>}
        <button className="btn btn-primary" onClick={pending.length<media.length ? props.onResults : onStart} disabled={!media.length}>
          <PencilLine size={16}/>{pending.length<media.length?'檢查回答':'開始標註'}
        </button>
      </div>
    </div>
    <div className="dash-stats">
      {stats.map(({label,unit,value,icon:Icon})=><div key={label}>
        <span><Icon size={16}/>{label}</span><strong>{count(value)}</strong><small>{unit}</small>
      </div>)}
    </div>
    <div className="dash-source">{live && <>前兩項為<a href="https://tag.observe.tw/" target="_blank" rel="noreferrer">新文易數</a>全站統計，標註表初始按近 24 小時收錄篇數排列。</>}<a href="#method">資料與計算說明</a></div>
    <div className="dash-lead">
      <Scoreboard {...props}/>
      <div className="dash-side">
        <Headlines compact onMedia={onMedia} onMore={()=>onExplore('topics')}/>
        {web && <button className="dash-card dash-route" onClick={()=>onExplore('public')}>
          <Users size={20}/>比較兩家媒體的讀者觀察 <ArrowRight size={16}/>
        </button>}
        <button className="dash-card dash-route" onClick={()=>onExplore('studio','tiers')}>
          <Layers size={20}/>建立我的推薦分層 <ArrowRight size={16}/>
        </button>
      </div>
    </div>
    {live && <EventStrip onMore={()=>onExplore('topics')}/>}
    <div className="dash-columns">
      <Pulse onMedia={onMedia} onMore={id=>onExplore('public',id)}/>
      <section className="dash-card dash-mine">
        <div className="dash-top"><h2><ChartColumn size={19}/>我的觀察分布</h2>
          <button className="dash-link" onClick={props.onResults}>查看總覽 <ArrowRight size={15}/></button>
        </div>
        <p>{n ? '按已回答的 '+n+' 家計算，複選會分別計入。' : '標註一家媒體，這裡就會顯示你的分類。'}</p>
        <dl>{OPTIONS.slice(0,8).map(({id,label})=>{
          const value=groups.find(g=>g.id===id)?.items.length ?? 0
          return <div key={id} data-direction={id}><dt>{label}</dt><dd><i><b style={{width:(n ? value/n*100 : 0)+'%'}}/></i><span>{n?value+' 家':'—'}</span></dd></div>
        })}</dl>
        <div className="dash-actions">
          {online && <button className="dash-link" onClick={signedIn?onHistory:onAccount}>{signedIn?'查看我的紀錄':'登入或註冊'} <ArrowRight size={15}/></button>}
          <button className="btn" disabled={!n} onClick={()=>onExplore('share')}><Share2 size={16}/>製作我的圖卡</button>
        </div>
      </section>
    </div>
    <nav className="dash-tools" aria-label="延伸探索">
      <button onClick={()=>onExplore('studio')}><Heart/>我的媒體清單</button>
      <button onClick={()=>onExplore('studio','tiers')}><Layers/>推薦分層</button>
      <button onClick={()=>onExplore('studio','matrix')}><ChartColumn/>偏好對照</button>
      <button onClick={()=>onExplore('studio','support')}><Users/>支持與反對圖卡</button>
      {web && <button onClick={()=>onExplore('topics')}><Activity/>時事與文章</button>}
    </nav>
  </main></NewsProvider>
}
