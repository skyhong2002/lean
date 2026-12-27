import { useEffect, useState } from 'react'
import { Consent, readReceipt, forgetReceipt } from './Consent'
import { Timeline } from './Timeline'
import { Compare } from './Compare'
import { Distribution } from './Distribution'
import { Parallel } from './Parallel'
import { reportMedia } from './usePublic'
import type { BallotProps, Snapshot } from './types'
import './community.css'

export function Community(props:BallotProps) {
  const { period } = props
  const [view,setView] = useState(period)
  const [snapshot,setSnapshot] = useState<Snapshot & {view:string; attempt:number}>()
  const [failed,setFailed] = useState(false)
  const [attempt,setAttempt] = useState(0)
  const [show,setShow] = useState(false)
  const refresh = () => setAttempt(n => n+1)
  useEffect(() => {
    let active = true
    let busy = false
    async function reload() {
      if (document.hidden || busy) return
      busy = true
      const receipt = readReceipt(period)
      try {
        const url = '/api/community?' + new URLSearchParams({period,view})
        const r = await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),
          headers:receipt ? {'X-Lean-Receipt':receipt} : {}})
        if (!r.ok) throw Error()
        const result:Snapshot = await r.json()
        if (!active) return
        if (result.withdrawn && receipt) forgetReceipt(period,receipt)
        setSnapshot({...result,view,attempt})
        setFailed(false)
      } catch {
        if (active) { setFailed(true); setSnapshot(undefined) }
      } finally { busy = false }
    }
    void reload()
    const timer = setInterval(reload,30000)
    document.addEventListener('visibilitychange',reload)
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange',reload) }
  },[period,view,attempt])

  if (failed) return <p className="community-note">群體統計暫時無法讀取。<button className="btn" onClick={refresh}>重試</button></p>
  if (!snapshot) return null
  const {paused,windows,reports} = snapshot
  const media = reportMedia(props.media,reports)
  const selected = windows.find(w => w.period === view)
  return <div className="community">
    <Consent {...props} snapshot={snapshot} refresh={refresh}/>
    {(snapshot.active || windows.length > 0 || paused) &&
      <details onToggle={event=>setShow(event.currentTarget.open)}>
        <summary>查看已公開的群體分布</summary>
        {show && (snapshot.attempt !== attempt ? <p>更新中…</p> : paused ? <p>目前暫停發布。</p> : <>
          <Timeline windows={windows} period={view} onChange={setView}/>
          {view !== snapshot.view ? <p>更新中…</p> : <>
            {view === period && <Compare {...props} reports={reports} windowInfo={selected}/>}
            {selected && <Parallel key={view} reports={reports} media={media} windowInfo={selected}/>}
            <Distribution reports={reports} media={media}/>
          </>}
        </>)}
      </details>}
  </div>
}
