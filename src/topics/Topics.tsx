import { useEffect, useState } from 'react'
import { BookOpen, EyeOff, FileSearch, ListChecks, MessagesSquare, PencilLine, ScanEye, Vote } from 'lucide-react'
import { Headlines, NewsProvider } from '../news/Headlines'
import { Background } from './Background'
import { Agenda } from './Agenda'
import { Rounds } from './Rounds'
import { Quiz } from './Quiz'
import { Poll } from './Poll'
import { Reason } from './Reason'
import { Related } from './Related'
import { Reminder } from './Reminder'
import { Statements } from './Statements'
import type { Content } from './content'

function ReadingSteps({blind=false}:{blind?:boolean}) {
  return <ol className="topic-steps">
    {blind ? <>
      <li><EyeOff/>隱去來源</li>
      <li><PencilLine/>標註觀點</li>
      <li><ScanEye/>揭曉媒體</li>
    </> : <>
      <li><FileSearch/>看事件背景</li>
      <li><ListChecks/>測驗理解</li>
      <li><MessagesSquare/>表達看法</li>
    </>}
  </ol>
}

function unexpired(feed: Content): Content {
  const at = Date.now()
  return {
    materials:feed.materials.filter(item=>item.license.expiresAt>at),
    topics:feed.topics.filter(t=>t.poll.closesAt>at),
  }
}

export function Topics({onMedia}:{onMedia:(id:string)=>void}) {
  const [feed,setFeed] = useState<Content|null>()
  const [selection,select] = useState('')
  useEffect(()=>{
    let active = true
    let busy = false
    function resume() {
      if (document.hidden) return
      setFeed(current => current && unexpired(current))
      void load()
    }
    async function load() {
      if (busy || document.hidden) return
      busy = true
      try {
        const response = await fetch('/api/content',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
        if (!response.ok) throw Error()
        const value:Content = await response.json()
        if (active) setFeed(unexpired(value))
      } catch {
        if (active) setFeed(null)
      } finally { busy = false }
    }
    void load()
    const timer = setInterval(load,30000)
    document.addEventListener('visibilitychange',resume)
    return () => { active=false; clearInterval(timer); document.removeEventListener('visibilitychange',resume) }
  },[])
  useEffect(()=>{
    if (!feed) return
    const now = Date.now()
    const deadline = Math.min(...feed.materials.map(i=>i.license.expiresAt),...feed.topics.map(t=>t.poll.closesAt))
    if (!Number.isFinite(deadline)) return
    const timer = setTimeout(()=>{
      setFeed(current => current && unexpired(current))
    },Math.min(deadline-now,2_147_483_647))
    return ()=>clearTimeout(timer)
  },[feed])

  const selected = feed?.topics.find(t=>t.poll.id===selection)
  function jump(id:string) {
    const target = document.getElementById(id)
    target?.focus({preventScroll:true})
    target?.scrollIntoView()
  }
  return <main className="flow topics news-page">
    <div className="news-sections">
      <h1>時事與文章</h1>
      <nav aria-label="本頁區段">
        <button type="button" onClick={()=>jump('news-current')}>即時新聞</button>
        <button type="button" onClick={()=>jump('news-events')}>同題報導</button>
        <button type="button" onClick={()=>jump('topic-polls')}>議題表態</button>
        <button type="button" onClick={()=>jump('topic-blind')}>文章盲測</button>
      </nav>
    </div>
    <NewsProvider><Headlines onMedia={onMedia}/></NewsProvider>
    <p>議題與文章盲測只使用編輯核准的資料。這兩區的回答只留在本頁，離開後清除。</p>
    <div className="topic-activities">
      <section className="topic-activity">
        <h2 id="topic-polls" tabIndex={-1}><Vote size={19}/>時事議題</h2>
        {!feed?.topics.length && <ReadingSteps/>}
        {!feed ? <p role="status">{feed===null ? '目前無法讀取議題，稍後會自動重試。' : '正在讀取議題…'}</p> :
        selected ? <article key={selected.poll.id+':'+selected.poll.version}>
          <button type="button" className="btn" onClick={()=>select('')}>回到議題清單</button>
          <Background items={selected.evidence}/>
          {!!selected.statements.length && <Statements items={selected.statements}/>}
          {!!selected.quiz.length && <Quiz items={selected.quiz}/>}
          <div id="poll"><Poll poll={selected.poll}/></div>
          <Reason/>
          <Reminder poll={selected.poll}/>
          {!!selected.related.length && <Related items={selected.related}/>}
        </article> : <Agenda items={feed.topics.map(t=>t.poll)} onChoose={select}/>}
      </section>
      <section className="topic-activity">
        <h2 id="topic-blind" tabIndex={-1}><BookOpen size={19}/>隱去來源讀文章</h2>
        {!feed?.materials.length && <ReadingSteps blind/>}
        {!feed ? <p role="status">{feed===null ? '目前無法讀取文章，稍後會自動重試。' : '正在讀取文章…'}</p> :
          <Rounds items={feed.materials}/>}
      </section>
    </div>
  </main>
}
