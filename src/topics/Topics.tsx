import { useEffect, useState } from 'react'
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

export function Topics() {
  const [feed,setFeed] = useState<Content|null>()
  const [selection,select] = useState('')
  useEffect(()=>{
    let active = true
    let busy = false
    async function load() {
      if (busy || document.hidden) return
      busy = true
      try {
        const response = await fetch('/api/content',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
        if (!response.ok) throw Error()
        const value:Content = await response.json()
        if (active) setFeed(value)
      } catch {
        if (active) setFeed(null)
      } finally { busy = false }
    }
    void load()
    const timer = setInterval(load,30000)
    document.addEventListener('visibilitychange',load)
    return () => { active=false; clearInterval(timer); document.removeEventListener('visibilitychange',load) }
  },[])
  useEffect(()=>{
    if (!feed) return
    const now = Date.now()
    const deadline = Math.min(...feed.materials.map(i=>i.license.expiresAt),...feed.topics.map(t=>t.poll.closesAt))
    if (!Number.isFinite(deadline)) return
    const timer = setTimeout(()=>{
      const at = Date.now()
      setFeed({materials:feed.materials.filter(item=>item.license.expiresAt>at),topics:feed.topics.filter(t=>t.poll.closesAt>at)})
    },Math.min(deadline-now,2_147_483_647))
    return ()=>clearTimeout(timer)
  },[feed])

  const selected = feed?.topics.find(t=>t.poll.id===selection)
  return <main className="flow topics">
    <h1>時事與文章</h1>
    <p>從編輯核准的資料了解事件，再記下自己的看法。此處選擇只留在本頁，離開後清除。</p>
    {!feed ? <p role="status">{feed===null ? '目前無法讀取，稍後會自動重試。' : '讀取中…'}</p> : <>
      <h2>時事議題</h2>
      {selected ? <article key={selected.poll.id+':'+selected.poll.version}>
        <button type="button" className="btn" onClick={()=>select('')}>回到議題清單</button>
        <Background items={selected.evidence}/>
        {!!selected.statements.length && <Statements items={selected.statements}/>}
        {!!selected.quiz.length && <Quiz items={selected.quiz}/>}
        <div id="poll"><Poll poll={selected.poll}/></div>
        <Reason/>
        <Reminder poll={selected.poll}/>
        {!!selected.related.length && <Related items={selected.related}/>}
      </article> : <Agenda items={feed.topics.map(t=>t.poll)} onChoose={select}/>}
      <h2>隱去來源讀文章</h2>
      <Rounds items={feed.materials}/>
    </>}
  </main>
}
