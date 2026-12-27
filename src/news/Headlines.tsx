import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronRight, Copy, Layers, Newspaper, PenLine, RefreshCw, Search } from 'lucide-react'
import type { NewsArticle, NewsFeed } from '../../server/news'
import { MediaMark } from '../art/MediaMark'
import { useMedia } from '../live'
import './news.css'

const external = {target:'_blank', rel:'noopener noreferrer'}
const taipei = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
})
const format = (date:string) => taipei.format(new Date(date))

const NewsContext = createContext<{feed?:NewsFeed|null;retry:()=>void}|null>(null)

export function NewsProvider({children,enabled=true}:{children:ReactNode; enabled?:boolean}) {
  const live = useMedia().live && enabled
  const [feed,setFeed] = useState<NewsFeed|null>()
  const [attempt,setAttempt] = useState(0)
  useEffect(()=>{
    if (!live) { setFeed(undefined); return }
    const controller = new AbortController()
    let busy = false
    let expiry:number | undefined
    async function refresh() {
      if (document.hidden || busy) return
      busy = true
      try {
        const start = performance.now()
        const response = await fetch('/api/news', {
          credentials:'omit', cache:'no-store', redirect:'error',
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]),
        })
        if (!response.ok) throw Error()
        const value:NewsFeed = await response.json()
        if (!Number.isFinite(Date.parse(value.generatedAt)) ||
            !Array.isArray(value.articles) || !Array.isArray(value.events)) throw Error()
        if (controller.signal.aborted) return
        clearTimeout(expiry)
        // The server already deducted its own upstream wait from both lifetimes.
        const measuredAt = Math.min(performance.now(),start + Math.max(0,value.waitMs ?? 0))
        // A response can cross one deadline in transit. Keep the other
        // source visible until its own deadline, even during a slow refresh.
        function display() {
          const elapsed = performance.now() - measuredAt
          const news = Math.min(value.articlesValidFor,300000) - elapsed
          const events = Math.min(value.eventsValidFor,300000) - elapsed
          if (!(news > 0 || events > 0)) return setFeed(null)
          setFeed({...value,
            articlesAvailable:news > 0 && value.articlesAvailable, articles:news > 0 ? value.articles : [],
            eventHour:events > 0 ? value.eventHour : null, events:events > 0 ? value.events : [],
          })
          expiry = window.setTimeout(display,Math.ceil(Math.min(news > 0 ? news : Infinity,events > 0 ? events : Infinity)))
        }
        display()
      } catch {
        if (!controller.signal.aborted) {
          clearTimeout(expiry)
          setFeed(null)
        }
      } finally { busy = false }
    }
    void refresh()
    const timer = setInterval(refresh,60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      clearTimeout(expiry)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[live,attempt])
  function retry() {
    setFeed(undefined)
    setAttempt(n=>n+1)
  }
  return <NewsContext.Provider value={{feed:live ? feed : null,retry}}>{children}</NewsContext.Provider>
}

type MediaAction = {onMedia?:(id:string)=>void}
type Props = MediaAction & {onMore?:()=>void; compact?:boolean}

function Story({article,compact,onMedia}: Props & {article:NewsArticle}) {
  const {media} = useMedia()
  const outlet = media.find(item=>item.id===article.media)
  const [notice,setNotice] = useState('')
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(article.url)
      setNotice('已複製連結')
    } catch { setNotice('請長按或右鍵複製標題連結') }
  }
  return <li className="news-story">
    <div className="news-byline">
      <MediaMark news media={outlet ?? {id:article.media, name:article.mediaTitle}}/>
      <strong>{outlet?.name ?? article.mediaTitle}</strong>
      <time dateTime={article.publishedAt}>{format(article.publishedAt)}</time>
      {!compact && <button type="button" onClick={copyLink} title="複製原文連結" aria-label={'複製原文連結，'+article.title}>
        <Copy size={14}/>
      </button>}
      {outlet && onMedia && <button type="button" onClick={()=>onMedia(outlet.id)} aria-label={'標註媒體觀點，'+outlet.name}>
        <PenLine size={13}/>標註媒體
      </button>}
    </div>
    <a className="news-title" href={article.url} {...external}>{article.title}<span className="sr-only">（另開原文）</span></a>
    {notice && <span className="news-share" role="status">{notice}</span>}
  </li>
}

function Source({date,chart}: {date?:string|null;chart?:boolean}) {
  return <div className="news-source">
    <a href="https://tag.observe.tw/" {...external}>資料來源：新文易數 tag.observe.tw <ArrowUpRight size={13}/></a>
    {chart && <span>長條圖為近 12 小時逐時收錄量，愈右愈新，各圖獨立縮放。</span>}
    {date && <time dateTime={date}>{format(date)} 更新</time>}
  </div>
}

function Hourly({hours}:{hours:number[]}) {
  const peak = Math.max(...hours,1)
  return <span className="news-volume" role="img" aria-label={'近 12 小時逐時收錄篇數，由早到晚 '+hours.join('、')}>
    {hours.map((count,i)=><span key={i} title={`${12-i} 至 ${11-i} 小時前收錄 ${count} 篇`}
      style={{height:count ? Math.max(2,Math.round(count/peak*24)) : 0}}/>)}
  </span>
}

export function EventStrip({onMore}:{onMore:()=>void}) {
  const {live} = useMedia()
  const {feed,retry} = useContext(NewsContext)!
  return <section className="news-panel news-strip">
    <div className="news-heading">
      <h2><Layers size={18}/>同題報導</h2>
      <button type="button" onClick={onMore}>比較各家標題 <ChevronRight size={15}/></button>
    </div>
    {!live ? <p>本機版未連接即時事件。</p> : feed===undefined ? <p>讀取同題報導中…</p> :
      !feed?.eventHour ? <div className="news-retry">
        <p>暫時無法取得同題報導。</p>
        <button type="button" onClick={retry}><RefreshCw size={14}/>重試事件</button>
      </div> : !feed.events.length ? <p>這個時段沒有可對照的事件。</p> :
      <div className="news-strip-grid">
        {feed.events.slice(0,3).map(event=><a key={event.url} href={event.url} {...external}>
          <strong>{event.title} <ArrowUpRight size={15}/></strong>
          <span className="news-strip-row">
            <span>24 小時刊出 <b>{event.count?.toLocaleString('zh-TW') ?? '—'}</b> 篇</span>
            {!!event.hours.length && <Hourly hours={event.hours}/>}
          </span>
        </a>)}
      </div>}
    <Source date={feed?.eventHour} chart={feed?.events.some(event=>event.hours.length)}/>
  </section>
}

function Events({feed,onMedia}: MediaAction & {feed?:NewsFeed|null}) {
  return <section className="news-panel news-events">
    <div className="news-heading"><h2 id="news-events" tabIndex={-1}><Layers size={18}/>同題報導</h2></div>
    {feed?.eventHour ? <>
      <p>展開比較各家標題。篇數是近 24 小時刊出的同題報導。小圖顯示近 12 小時的逐時收錄量，由左至右、各自縮放。</p>
      {feed.events.length===0 && <p>這個時段沒有可對照的事件。</p>}
      {feed.events.map(event=><details key={event.url}>
        <summary><ChevronRight size={16}/><strong>{event.title}</strong>
          {!!event.hours.length && <Hourly hours={event.hours}/>}
          {event.count!==null && <span>{event.count.toLocaleString('zh-TW')} 篇</span>}
        </summary>
        <ul>{event.articles.map(article=><Story key={article.id} article={article} onMedia={onMedia} compact/>)}</ul>
        <a className="news-external" href={event.url} {...external}>前往新文易數對照標題 <ArrowUpRight size={14}/></a>
      </details>)}
    </> : <p>{feed===undefined ? '讀取同題報導中…' : '暫時無法取得同題報導。'}</p>}
    <Source date={feed?.eventHour}/>
  </section>
}

export function Headlines({onMedia,onMore,compact=false}:Props) {
  const {live,media} = useMedia()
  const {feed,retry} = useContext(NewsContext)!
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(8)
  const term = query.trim().toLowerCase()
  const names = new Map(media.map(({id,name})=>[id,name]))
  const stories = feed?.articles.filter(article=>
    !term || [article.title,article.mediaTitle,article.media,names.get(article.media)]
      .some(text=>text?.toLowerCase().includes(term))) ?? []
  const shown = stories.slice(0,compact ? 5 : limit)
  const unavailable = feed===null || feed?.articlesAvailable===false
  const list = <section className={'news-panel'+(compact?' news-compact':'')}>
    <div className="news-heading">
      <h2 id="news-current" tabIndex={-1}><Newspaper size={18}/>即時新聞</h2>
      {onMore && <button type="button" onClick={onMore}>更多新聞 <ChevronRight size={15}/></button>}
    </div>
    {!live ? <p>本機版未連接即時新聞。</p> : unavailable ? <div className="news-retry">
      <p>暫時無法取得最新報導。</p>
      <button type="button" onClick={retry}><RefreshCw size={14}/>重試新聞</button>
    </div> : !feed ? <p role="status">讀取新聞中…</p> : <>
      {!compact && <>
        <p>列出近 3 小時收錄、24 小時內刊出的最新報導，最多 40 篇。標註時請回想該媒體近 28 天的政治報導。</p>
        <label className="news-search">
          <Search size={16}/>
          <input type="search" placeholder="搜尋標題或媒體" aria-label="搜尋標題或媒體" value={query}
            onChange={e=>{setQuery(e.target.value);setLimit(8)}}/>
          <span>{stories.length} 篇</span>
        </label>
      </>}
      {!shown.length ? <p>{term ? '找不到符合的報導，請換個關鍵字。' : '目前沒有符合時間範圍的報導。'}</p> :
        <ul>{shown.map(article=><Story key={article.id} article={article} compact={compact} onMedia={onMedia}/>)}</ul>}
      {!compact && limit<stories.length &&
        <button type="button" className="news-more" onClick={()=>setLimit(n=>n+8)}>載入更多報導（還有 {stories.length-limit} 篇）</button>}
      {!compact && !media.length && <p>取得媒體清單後，就能從這裡標註媒體。</p>}
    </>}
    <Source date={feed?.articlesAvailable ? feed.generatedAt : null}/>
  </section>
  if (compact) return list
  return <div className="news-columns">{list}<Events feed={live ? feed : null} onMedia={onMedia}/></div>
}
