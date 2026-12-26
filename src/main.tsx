import { PublicBoard } from './community/PublicBoard'
import { Community } from './community/Community'
import { Studio } from './expressions/Studio'
import { Insights } from './insights/Insights'
import { Topics } from './topics/Topics'
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './base.css'
import { Ballot, Header } from './Ballot'
import { Directory, DirectoryStatus, useDirectory } from './live'
import { answerLabels, observationPeriod, setAnswer, summary, toggleChoice, type Answers, type Choice } from './model'
import { ALL_MEDIA } from './catalog'
import { newMetrics, recordCompletion, recordShare, type ShareEvent } from './metrics'
import { Results } from './Results'
import { Share } from './Share'
import { Study } from './Study'
import { Home } from './Home'
import { Contribute } from './Contribute'
import { Account } from './Account'
import { Save } from './Save'
import { api, bindAccount, type Session, type Saved, type User } from './api'

import './flow.css'
import { useGuide, MethodPage, type Page } from './Method'
import { SiteFooter } from './SiteFooter'

// Only public destinations can be linked. A URL never contains answers or a selected outlet.
const destinations = ['home','contribute','public','insights','topics','studio'] as const
function publicHash(page: Page) {
  return destinations.some(id => id === page) && page !== 'home' ? '#/' + page : ''
}
function route(): Page {
  return destinations.find(id=>location.hash === '#/' + id) ?? 'home'
}

function App() {
  const [period,setPeriod] = useState(() => observationPeriod())
  const [page, setPage] = useState<Page>(route)
  const guide = useGuide(publicHash(page))
  const [mode, setMode] = useState<string>()
  const [outlet, setOutlet] = useState<string>()
  const [session,setSession] = useState<Session | null>(null)
  const [oauthError,setOauthError] = useState(false)
  const user = session?.user ?? null
  const sessionRef = useRef<Session | null>(null)
  const generation = useRef(0)
  const channel = useRef<BroadcastChannel | null>(null)
  const [locked,setLocked] = useState(false)
  const [notice,setNotice] = useState('')
  const [answers, setAnswers] = useState<Answers>({})
  const [activeId, setActiveId] = useState('')
  // Only a random entry key goes into browser history. The selected brand
  // lives with this draft and cannot be recovered after reload or sign-out.
  const ballotVisits = useRef(new Map<string,string>())
  const publicVisits = useRef(new Map<string,string>())
  const [metrics, setMetrics] = useState(newMetrics)
  const directory = useDirectory(session?.media === true)
  const {media: MEDIA} = directory
  const report = useMemo(() => summary(MEDIA, answers), [MEDIA,answers])
  const index = activeId ? MEDIA.findIndex(item=>item.id===activeId) : 0
  const current = MEDIA[index]
  const missing = Object.keys(answers).filter(id=>!MEDIA.some(item=>item.id===id))
  function setIndex(position: number) { setActiveId(MEDIA[position]?.id ?? '') }
  useEffect(()=>{
    if (page==='ballot' && current && !activeId) setActiveId(current.id)
    if (page==='ballot' && activeId && history.state?.visit) ballotVisits.current.set(history.state.visit,activeId)
  },[current,activeId,page])
  useEffect(()=>{
    if (page!=='public' || guide.visible || location.protocol==='file:') return
    const visit = history.state?.visit ?? crypto.randomUUID()
    if (!history.state?.visit) history.replaceState({page,visit},'')
    publicVisits.current.set(visit,outlet ?? '')
  },[page,outlet,guide.visible])

  useEffect(() => {
    function openRoute(event: PopStateEvent) {
      if ((guide.visible && !location.hash.startsWith('#/')) || location.pathname.endsWith('/method/') || /^#(method|guide|login-error)/.test(location.hash)) return
      setMode(undefined)
      setOutlet(route()==='public' ? publicVisits.current.get(event.state?.visit) : undefined)
      const target = event.state?.page
      if (!location.hash && target==='ballot') {
        const id = ballotVisits.current.get(event.state.visit)
        if (id) setActiveId(id)
        setPage(id ? 'ballot' : 'home')
        return
      }
      setPage(!location.hash && ['results','share','login','settings','history'].includes(target) ? target : route())
    }
    window.addEventListener('popstate',openRoute)
    return () => window.removeEventListener('popstate',openRoute)
  },[guide.visible])
  const focusTarget = useRef<HTMLDivElement>(null)
  const lastPage = useRef(page)

  useEffect(() => {
    if (page === lastPage.current) return
    lastPage.current = page
    window.scrollTo(0, 0)
    focusTarget.current?.focus({ preventScroll: true })
  }, [page])

  useEffect(() => {
    // Back/forward cache can restore an entire JS heap, including private choices.
    function onRestore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', onRestore)
    return () => window.removeEventListener('pageshow', onRestore)
  }, [])

  function resetDraft() {
    ballotVisits.current.clear()
    setAnswers({})
    setIndex(0)
    setPeriod(observationPeriod())
    setMetrics(newMetrics())
  }

  function returnHome() {
    if (location.hash.startsWith('#/') || history.state?.page) history.replaceState(null,'',location.pathname)
    setPage('home')
  }

  function setUser(next: User | null, notify = true) {
    if (notify && sessionRef.current?.user?.id !== next?.id) channel.current?.postMessage('changed')
    generation.current++
    const updated = { ...sessionRef.current!, user: next }
    bindAccount(next)
    sessionRef.current = updated
    setSession(updated)
    setLocked(false)
    if (!next) {
      publicVisits.current.clear()
      resetDraft()
      returnHome()
    }
    setNotice('')
    setOauthError(false)
  }

  useEffect(() => {
    if (location.protocol === 'file:') return
    let active = true
    function expire() {
      setUser(null,false)
      setNotice('登入狀態已改變，已清除本頁內容。請重新登入。')
    }
    async function check() {
      const current = ++generation.current
      try {
        const value = await api<Session>('/api/me')
        if (!active || generation.current !== current || typeof value.google !== 'boolean') return
        if (sessionRef.current?.user && sessionRef.current.user.id !== value.user?.id) expire()
        else if (sessionRef.current && !sessionRef.current.user && value.user) {
          setNotice('這個瀏覽器已在另一頁登入，儲存前請確認帳號。')
          returnHome()
        }
        setLocked(false)
        bindAccount(value.user)
        sessionRef.current = value
        setSession(value)
        if (location.hash === '#login-error') {
          history.replaceState(null,'',location.pathname)
          setOauthError(true)
          setPage('login')
        }
      } catch {
        if (active && generation.current === current && sessionRef.current?.user) setLocked(true)
      }
    }
    function refresh() { if (!document.hidden) void check() }
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('lean-session')
      channel.current.onmessage = () => {
        if (sessionRef.current?.user) expire()
        void check()
      }
    }
    void check()
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('lean-session-ended',expire)
    return () => {
      active = false
      channel.current?.close()
      channel.current = null
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
      window.removeEventListener('lean-session-ended',expire)
    }
  },[])

  function restore(row: Saved) {
    ballotVisits.current.clear()
    setPeriod(row.period)
    setAnswers(row.answers)
    setIndex(Math.max(0,MEDIA.findIndex(item => !row.answers[item.id])))
    navigate('results')
    setMetrics(newMetrics())
  }

  function navigate(to: Page) {
    if (page === to) {
      if (guide.visible) guide.close()
      else window.scrollTo(0,0)
      return
    }
    if (import.meta.env.MODE === 'research' && page === 'study' && !window.confirm('離開後會清除研究練習和觀察筆記。你的媒體作答會保留。確定離開？')) return
    if (guide.visible) guide.close()
    const hash = publicHash(to)
    if (location.protocol !== 'file:' && to !== 'study') {
      const visit = to==='ballot' ? crypto.randomUUID() : undefined
      history.pushState({page:to,visit},'',location.pathname + location.search + hash)
    }
    if (page === 'share') track('exitPreview')
    if (to === 'results' && report.answered.length) {
      setMetrics(prev => ({ ...prev, eligible: true }))
    }
    if (to === 'results' && MEDIA.length && report.pending.length === 0) {
      const now = performance.now()
      const unfamiliar = report.answered.filter(m => answers[m.id]?.includes('unfamiliar')).length
      setMetrics(prev => recordCompletion(prev, now, report.skipped.length, unfamiliar, MEDIA.length))
    }
    setPage(to)
  }

  function explore(to: Page, detail?:string) {
    setMode(to==='studio' ? detail : undefined)
    if (to!=='public' || page!=='public' || detail) setOutlet(to==='public' ? detail : undefined)
    navigate(to)
  }

  function change(id:string, choice: Choice) {
    const now = performance.now()
    setMetrics(prev => prev.startedAt === null ? { ...prev, startedAt: now } : prev)
    setAnswers(prev => setAnswer(prev, id, toggleChoice(prev[id], choice)))
  }

  function clearOne(id: string) {
    setAnswers(prev => setAnswer(prev, id, []))
  }

  function clearAll() {
    if (!window.confirm('要清除這一輪的全部回答嗎？清除後無法復原。')) return
    resetDraft()
    navigate('ballot')
  }

  function edit(id: string) {
    setActiveId(id)
    navigate('ballot')
  }

  function track(event: ShareEvent) {
    setMetrics(prev => recordShare(prev, event))
  }

  if (locked) return <main className="flow">
    <h1>無法確認登入狀態</h1>
    <p>已暫時隱藏私人內容。請檢查網路後重試。</p>
    <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event('focus'))}>重新確認</button>
  </main>
  const results = () => navigate('results')
  return (
    <Directory.Provider value={directory}>
      <Header page={page} guide={guide} user={user} online={!!session}
        onExplore={explore} onAccount={navigate} onSignOut={() => setUser(null)} onHome={() => navigate('home')} answered={Object.keys(answers).length} total={MEDIA.length}
        onResults={results} onStudy={() => navigate('study')} />
      <div hidden={guide.visible} ref={focusTarget} tabIndex={-1} className="page-content">
        {notice && <p className="local-notice" role="alert">{notice}</p>}
        {page !== 'home' && !!missing.length && !!MEDIA.length && <div className="local-notice">
          <p role="status">有 {missing.length} 家已標註媒體暫時未出現在最新名單。可以等名單恢復，或在總覽移除暫缺回答，再儲存或提交。</p>
          {page === 'results' && missing.map(id=>{
            const name = ALL_MEDIA.find(m=>m.id===id)?.name ?? id
            return <div key={id} className="flow-actions">
              <span>{name} · {answerLabels(answers[id]).join('、') || '略過'}</span>
              <button className="flow-link" aria-label={'移除'+name+'的暫缺回答'} onClick={()=>clearOne(id)}>移除</button>
            </div>
          })}
        </div>}
        {page === 'public' && <PublicBoard first={outlet} setFirst={setOutlet} onMedia={edit} onStart={()=>navigate('contribute')}/>}
        {page === 'studio' && <Studio onMedia={edit} initial={mode}/>}
        {page === 'insights' && <Insights onMedia={edit} onPublic={id=>explore('public',id)}/>}
        {page === 'topics' && <Topics onMedia={edit}/>}
        {page === 'home' && <Home onExplore={explore}/>}
        {page === 'contribute' && <Contribute onExplore={explore} onChange={change} period={period} answers={answers} signedIn={!!user} online={!!session}
          onStart={() => edit(report.pending[0]?.id ?? MEDIA[0].id)}
          onMedia={edit} onResults={results} onAccount={() => navigate('login')}
          onHistory={() => navigate('history')} />}
        {session && (page === 'login' || page === 'settings' || page === 'history') &&
          <Account screen={page} user={user} google={session.google} onUser={setUser} onRestore={restore}
            onNavigate={navigate} hasDraft={Object.keys(answers).length > 0} oauthError={oauthError} />}
        {!MEDIA.length && ['ballot','results','share'].includes(page) && <main className="flow">
          <DirectoryStatus />
          {page === 'results' && location.protocol !== 'file:' && <Community key={period} media={[]} period={period} answers={{}}/>}
        </main>}
        {!!MEDIA.length && page === 'ballot' && !current && <main className="flow">
          <h1>目前這家媒體暫時無法載入</h1><p>先前的選擇仍留在本頁，請稍後再試或改選另一家。</p>
          <button className="btn" onClick={()=>navigate('contribute')}>選擇其他媒體</button>
        </main>}
        {current && page === 'ballot' && <Ballot onPublic={()=>explore('public',current.id)} media={MEDIA} period={period} index={index}
          answers={answers} onIndex={setIndex} onToggle={choice=>change(current.id,choice)} onReset={() => clearOne(current.id)}
          onNext={() => index === MEDIA.length - 1 ? results() : setIndex(index + 1)}
          onResults={results} />}
        {!!MEDIA.length && page === 'results' && <Results canReset={metrics.startedAt !== null || Object.keys(answers).length > 0}
          save={session && !missing.length && Object.keys(answers).length > 0 &&
            <Save key={JSON.stringify([user?.id,period,answers])} user={user} period={period} answers={answers}
              onLogin={() => navigate('login')} onHistory={() => navigate('history')} />} report={report} period={period} onEdit={edit}
          onClear={clearOne} onClearAll={clearAll} onShare={() => navigate('share')}
          community={location.protocol !== 'file:' && <Community key={period} media={MEDIA} period={period} answers={answers}/>} />}
        {!!MEDIA.length && page === 'share' && <Share media={report.answered} period={period}
          answers={answers} onExit={results} onEvent={track} />}
        {import.meta.env.MODE === 'research' && page === 'study' && <Study onExit={() => navigate('ballot')} metrics={metrics} />}
      </div>
      {guide.visible && <MethodPage guide={guide} page={page} />}
      <SiteFooter guide={guide} page={page} onHome={() => navigate('home')} />
    </Directory.Provider>
  )
}

if (location.protocol !== 'file:') {
  for (const [rel,href] of [['manifest','/manifest.webmanifest'],['apple-touch-icon','/pwa/icon-192.png']]) {
    document.head.append(Object.assign(document.createElement('link'), {rel,href}))
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
