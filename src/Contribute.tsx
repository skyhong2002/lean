import { SourceLinks } from './insights/SourceLinks'
import { useEffect, useState } from 'react'
import { Activity, ArrowRight, ChartColumn, ChevronLeft, ChevronRight, CircleCheck, Heart, Layers, ListChecks, PencilLine, Search, Share2, Users } from 'lucide-react'
import { usePublic } from './community/usePublic'
import { MediaMark } from './art/MediaMark'
import { filterMedia } from './expressions/useMediaList'
import { DirectoryStatus, useMedia } from './live'
import { observationPeriod, OPTIONS, summary, type Answers, type Choice, type Media } from './model'
import type { Page } from './Method'

type ContributeProps = {
  round: string[]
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

const count = (n:number) => n.toLocaleString('zh-TW')
function QuickRow({media:item,period,answers,onMedia,onChange,volume,max}:Pick<ContributeProps,'period'|'answers'|'onMedia'|'onChange'> & {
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
      <details className="dash-scope"><summary>收錄範圍</summary>{item.scope}<SourceLinks id={item.id} period={period}/></details>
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

function Scoreboard({round,period,answers,onChange,onMedia,onResults,onExplore}:ContributeProps) {
  const {media,data} = useMedia()
  const [search,setSearch] = useState('')
  const [page,setPage] = useState(0)
  const [filter,setFilter] = useState('all')
  const [matching,setMatching] = useState<Answers>({})
  // Article volume can change mid-answer. Only sort legacy unranked feeds.
  const [order,setOrder] = useState<string[]>([])
  useEffect(()=>{
    if (data && !data.ranking && !order.length) setOrder([...data.media].sort((a,b)=>(b.last24h ?? -1)-(a.last24h ?? -1)).map(m=>m.id))
  },[data,order.length])
  const invited = round.length > 0
  const roster = invited ? media.filter(m=>round.includes(m.id)) : media
  const list = filterMedia(roster,search).filter(m=>filter==='all' || (filter==='done')===!!matching[m.id]?.length)
  if(!data?.ranking && order.length && !invited) {
    const rank=new Map(order.map((id,i)=>[id,i]))
    list.sort((a,b)=>(rank.get(a.id) ?? order.length)-(rank.get(b.id) ?? order.length))
  }
  const [pageSize] = useState(()=>window.matchMedia('(max-width:660px)').matches && location.protocol!=='file:' ? 5 : 8)
  const perPage = invited || media.length<=8 ? 8 : pageSize
  const pages = Math.ceil(list.length/perPage)
  const current = Math.max(0,Math.min(page,pages-1))
  const start = current*perPage
  const volumes = new Map(data?.media.map(row=>[row.id,row.last24h]))
  const max = Math.max(1,...Array.from(volumes.values(),v=>v ?? 0))
  const {answered,skipped} = summary(roster,answers)
  return <section className="dash-card dash-panel">
    <div className="dash-top">
      <h2><PencilLine size={19}/>{invited ? '你怎麼看這份名單上的媒體？' : '標註媒體立場'}</h2>
      <span>{period}</span>
    </div>
    <p className="dash-question">近 28 天的台灣政治報導中，你常看到哪些觀點？<small>方向可複選，選「其他情況」會取代原選項。</small></p>
    {data?.ranking && <p className="dash-question"><small>依網站雷達 {data.ranking.month.slice(0,4)} 年 {Number(data.ranking.month.slice(-2))} 月新聞前 30 名排序。展開收錄範圍可查報導與本期影片。</small></p>}
    {invited ? <div className="round-summary">
      <span role="status">這組已答或略過 {answered.length + skipped.length} / {round.length} 家
        {media.length > 0 && roster.length < round.length && <> · {round.length-roster.length} 家暫時無法標註</>}
      </span>
      <button className="dash-link" onClick={()=>onExplore('contribute')}>看全部媒體 <ArrowRight size={15}/></button>
    </div> : <div className="dash-filter">
      <label><Search size={16}/><input aria-label="搜尋媒體或簡稱" type="search" value={search} placeholder="搜尋媒體或簡稱" onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
      <select aria-label="依標註進度篩選" value={filter} onChange={e=>{setFilter(e.target.value);setMatching(answers);setPage(0)}}>
        <option value="all">全部媒體</option><option value="todo">未標註</option><option value="done">已答或略過</option>
      </select>
    </div>}
    {filter!=='all' && <p className="dash-question"><small>保留篩選時的名單，方便複選或改答。</small> <button className="dash-link" onClick={()=>{setMatching(answers);setPage(0)}}>更新篩選</button></p>}
    {!media.length ? <DirectoryStatus/> : <>
      <div className="dash-head" aria-hidden="true"><span>媒體名稱</span><span>24 小時收錄</span><span>我的觀察</span></div>
      <div role="region" aria-label="從熟悉的媒體開始">
        <ul className="home-stations">{list.slice(start,start+perPage).map(m=>
          <QuickRow period={period} key={m.id} media={m} volume={volumes.get(m.id)} max={max} answers={answers} onChange={onChange} onMedia={onMedia}/>
        )}</ul>
        {!invited && !list.length && <p className="dash-empty" role="status">沒有符合的媒體，請調整搜尋或篩選條件。</p>}
      </div>
      {!invited && <div className="dash-pager">
        <span role="status">{list.length ? (start+1)+'–'+Math.min(start+perPage,list.length)+' / ' : ''}{list.length} 家</span>
        {pages>1 && <>
          <button aria-label="上一頁媒體" disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft size={18}/></button>
          <button aria-label="下一頁媒體" disabled={current+1>=pages} onClick={()=>setPage(current+1)}><ChevronRight size={18}/></button>
        </>}
        <button className="dash-link" onClick={()=>onExplore('insights')}>媒體規模與認知 <ArrowRight size={15}/></button>
      </div>}
    </>}
    <div className="dash-review">
      <div><strong>已答 {answered.length} 家　略過 {skipped.length} 家</strong><p>{location.protocol==='file:'?'本頁離線標註，不會送出。':'只填熟悉的媒體即可。確認同意後才會送出。'}</p></div>
      <button className="btn btn-primary" onClick={onResults}>{invited ? '檢查全部回答' : location.protocol==='file:' ? '檢查回答' : '檢查與提交'} <ArrowRight size={16}/></button>
    </div>
  </section>
}

export function Contribute(props:ContributeProps) {
  const {answers,onStart,onExplore,onHistory,onAccount,online,signedIn} = props
  const {media} = useMedia()
  const {answered,groups} = summary(props.round.length ? media.filter(m=>props.round.includes(m.id)) : media,answers)
  const n=answered.length
  const web=location.protocol!=='file:'
  const closed=props.period!==observationPeriod()
  const {data,failed} = usePublic()
  return <main className="lean-home contribute">
    <div className="dash-title">
      <h1>貢獻媒體觀察</h1>
      <div className="dash-actions">
        {!props.round.length && <button className="btn" onClick={onStart} disabled={!media.length}><ListChecks size={16}/>逐家標註</button>}
        <button className="btn btn-primary" onClick={props.onResults}>查看總覽 <ArrowRight size={16}/></button>
      </div>
    </div>
    <div className="dash-lead">
      <Scoreboard {...props}/>
      <aside className="dash-side">
        <section className="dash-card dash-mine">
          <div className="dash-top"><h2><ChartColumn size={19}/>{props.round.length ? '我對這組的看法' : '我的觀察分布'}</h2></div>
          <p>{n ? '已答 '+n+' 家。複選的媒體會出現在不同組。' : '標註一家媒體，這裡就會顯示你的分類。'}</p>
          <div className="dash-actions">
            {online && <button className="dash-link" onClick={signedIn?onHistory:onAccount}>{signedIn?'查看我的紀錄':'登入或註冊'} <ArrowRight size={15}/></button>}
            <button className="btn" disabled={!n} onClick={()=>onExplore('share')}><Share2 size={16}/>分享圖卡</button>
          </div>
          {n>0 && <ul className="my-groups">
            {groups.map(group=><li key={group.id} data-direction={group.id}>
              <strong>{group.label}</strong>
              <div>{group.items.map(m=><button className="dash-name" key={m.id}
                aria-label={'調整'+m.name+'的觀察，'+group.label} onClick={()=>props.onMedia(m.id)}>
                <MediaMark media={m}/><span>{m.name}</span>
              </button>)}</div>
            </li>)}
          </ul>}
          <details className="my-counts" open={!n && !props.round.length}><summary>各類家數</summary>
          <dl>{OPTIONS.slice(0,8).map(({id,label})=>{
            const value=groups.find(g=>g.id===id)?.items.length ?? 0
            return <div key={id} data-direction={id}><dt>{label}</dt><dd><i><b style={{width:(n ? value/n*100 : 0)+'%'}}/></i><span>{n?value+' 家':'—'}</span></dd></div>
          })}</dl></details>
        </section>
        <section className="dash-card contribute-note">
          <h2>{!web ? '離線標註' : closed ? '這份草稿已過收件期' : failed ? '暫時無法確認收件狀態' : !data ? '確認收件狀態中…'
            : data.active ? '今日開放自願提交' : '目前未開放提交'}</h2>
          <p>點媒體名稱可逐家查看選項說明。在清單或逐家標註時，回答只留在本頁，重新整理會清除草稿。</p>
          {web && (closed ? <p>仍可查看、分享或儲存這份回答。在總覽清除本輪回答可開始新一期，已儲存的紀錄會保留。</p>
            : data && !data.active ? <p>可在總覽撤回原本的回答。舊版紀錄不會計入即時統計。</p>
            : <p>在總覽核對、勾選同意並提交，才會納入統計。回答自收件日台灣零時起保存 90 天，可在同一瀏覽器撤回。分布經人工審核後才公開。</p>)}
          <button className="dash-link" onClick={()=>onExplore('home')}>回即時看板 <ArrowRight size={15}/></button>
        </section>
      </aside>
    </div>
    <nav className="dash-tools" aria-label="延伸探索">
      <button onClick={()=>onExplore('studio')}><Heart/>我的媒體清單</button>
      <button onClick={()=>onExplore('studio','tiers')}><Layers/>推薦分層</button>
      <button onClick={()=>onExplore('studio','matrix')}><ChartColumn/>偏好對照</button>
      <button onClick={()=>onExplore('studio','support')}><Users/>支持與反對圖卡</button>
      {web && <button onClick={()=>onExplore('topics')}><Activity/>時事與文章</button>}
    </nav>
  </main>
}
