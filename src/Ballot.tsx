import { SourceLinks } from './insights/SourceLinks'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Menu, X, Users, ArrowRight, Check, FlaskConical, History, Settings, LogOut, ExternalLink, LockKeyhole, Minus, Moon, RotateCcw, SkipForward, Sun } from 'lucide-react'
import { OPTIONS, QUESTION, type Answers, type Choice, type Media } from './model'
import { Radio, Wordmark } from './art/Art'
import { filterMedia } from './expressions/useMediaList'
import { MediaMark } from './art/MediaMark'
import { api, type User } from './api'
import { GuideLink, type Guide, type Page } from './Method'
import './ballot.css'

const DIRECTION_IDS: readonly Choice[] = ['blue', 'green', 'white', 'red']
const directions = OPTIONS.filter((option) => DIRECTION_IDS.includes(option.id))
const situations = OPTIONS.filter((option) => !DIRECTION_IDS.includes(option.id) && option.id !== 'skip')

const describe = (choices: readonly Choice[]) =>
  choices.includes('skip')
    ? '已略過'
    : OPTIONS.filter((option) => choices.includes(option.id)).map((option) => option.label).join('、')

// 起始值跟隨系統，切換只影響這次操作，不寫入任何儲存空間
function ThemeToggle({ theme }: { theme: User['theme'] }) {
  const [dark, setDark] = useState(() => theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark')
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setDark(query.matches)
    if (theme !== 'system') return
    query.addEventListener('change',update)
    return () => query.removeEventListener('change',update)
  },[theme])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  const Icon = dark ? Sun : Moon
  return (
    <button type="button" className="site-theme" aria-label="切換淺色／深色模式" title="切換淺色／深色模式" onClick={() => setDark(!dark)}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </button>
  )
}

type HeaderProps = {
  page: Page
  guide: Guide
  onHome: () => void
  onExplore: (page:Page)=>void
  onAccount: (page: 'login' | 'history' | 'settings') => void
  onSignOut: () => void
  online: boolean
  user: User | null
  onResults: () => void
  onStudy: () => void
  answered: number
  total: number
}

function useDropdown() {
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function close(e: Event) {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        trigger.current?.focus()
      } else if (box.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('keydown',close)
    document.addEventListener('pointerdown',close)
    document.addEventListener('focusin',close)
    return () => {
      document.removeEventListener('keydown',close)
      document.removeEventListener('pointerdown',close)
      document.removeEventListener('focusin',close)
    }
  },[open])
  return { box, trigger, open, setOpen }
}

function AccountMenu({ user, onAccount, onSignOut, answered }: HeaderProps) {
  const { box, trigger, open, setOpen } = useDropdown()
  const [error, setError] = useState('')
  if (!user) return <button type="button" className="site-login" onClick={() => onAccount('login')}>登入</button>
  function visit(to: 'settings' | 'history') { setOpen(false); onAccount(to) }
  async function logout() {
    if (answered && !confirm('登出會清除這個頁面的作答，已儲存的紀錄仍會保留。確定登出？')) return
    try { await api('/api/logout',{}); onSignOut() }
    catch { setError('登出未完成，請重試。') }
  }
  return <div ref={box} className="site-account">
    <button type="button" ref={trigger} className="site-avatar" aria-label={'帳號，' + user.name}
      aria-expanded={open} onClick={() => setOpen(!open)}>{Array.from(user.name)[0]}</button>
    {open && <div className="site-dropdown">
      <strong>{user.name}</strong>
      <button onClick={() => visit('history')}><History size={16}/>作答紀錄</button>
      <button onClick={() => visit('settings')}><Settings size={16}/>帳號設定</button>
      <button onClick={logout}><LogOut size={16}/>登出</button>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>
}

export function Header(props: HeaderProps) {
  const { guide, onHome, onResults, onStudy, answered, total, online, user } = props
  const page = guide.visible ? null : props.page
  const previous = import.meta.env.BASE_URL === '/previous/'
  const { box, trigger, open, setOpen } = useDropdown()
  useEffect(() => {
    if (!open) return
    const desktop = matchMedia('(min-width: 1024px)')
    const close = () => setOpen(false)
    desktop.addEventListener('change', close)
    window.addEventListener('popstate', close)
    return () => {
      desktop.removeEventListener('change', close)
      window.removeEventListener('popstate', close)
    }
  }, [open])
  return (
    <header className="site-header" data-previous={previous || undefined}>
      <div className="site-header-row">
        <button type="button" className="site-brand" onClick={onHome} aria-label="Lean，回到首頁">
          <Wordmark />
        </button>
        <div className="tool-menu" ref={box}>
          {previous && <button type="button" className="tool-menu-toggle" ref={trigger}
            aria-controls="tool-navigation" aria-expanded={open} onClick={() => setOpen(!open)}
            aria-label={open ? '關閉導覽選單' : '開啟導覽選單'}>
            {open ? <X size={22}/> : <Menu size={22}/>}
          </button>}
          <nav id="tool-navigation" className="site-nav" aria-label="主選單" onClick={() => setOpen(false)}>
            <div className="tool-group"><span>看板</span>
              <div>
                <button type="button" onClick={onHome} aria-current={page==='home'?'page':undefined}>
                  即時看板
                </button>
                <button type="button" onClick={()=>props.onExplore('contribute')} aria-current={page === 'contribute' ? 'page' : page === 'ballot' ? 'true' : undefined}>
                  貢獻
                </button>
                {location.protocol!=='file:' && <button type="button" onClick={()=>props.onExplore('public')} aria-current={page==='public'?'page':undefined}>群體分布</button>}
              </div>
            </div>
            <div className="tool-group"><span>工具</span>
              <div>
                {location.protocol!=='file:' && <button type="button" onClick={()=>props.onExplore('topics')} aria-current={page==='topics'?'page':undefined}>新聞與議題</button>}
                <button type="button" onClick={()=>props.onExplore('insights')} aria-current={page==='insights'?'page':undefined}>媒體規模</button>
                <button type="button" onClick={()=>props.onExplore('studio')} aria-current={page==='studio'?'page':undefined}>偏好清單</button>
              </div>
            </div>
            <div className="tool-group"><span>作答</span>
              <div>
                <button
                  type="button"
                  onClick={onResults}
                  aria-current={page === 'results' ? 'page' : page === 'share' ? 'true' : undefined}
                >
                  總覽與提交
                  {page !== 'home' && total > 0 && <><span className="site-count" aria-hidden="true">{answered}/{total}</span>
                  <span className="sr-only">，已處理 {answered} 家，共 {total} 家</span></>}
                </button>
                {import.meta.env.MODE === 'research' && <button type="button" onClick={onStudy} className="site-study" aria-label="試用研究" aria-current={page === 'study' ? 'page' : undefined}>
                  <FlaskConical size={17} aria-hidden="true" /><span>試用研究</span>
                </button>}
                <span className="site-help" data-current={guide.visible || undefined}>
                  <GuideLink guide={guide}><span>說明</span></GuideLink>
                </span>
              </div>
            </div>
          </nav>
        </div>
        <ThemeToggle key={user?.id + ':' + user?.theme} theme={user?.theme ?? 'system'} />
        {online && <AccountMenu key={String(page) + user?.id} {...props} />}
      </div>
    </header>
  )
}

type BallotProps = {
  onPublic:()=>void
  media: readonly Media[]
  period: string
  index: number
  answers: Answers
  onIndex: (index: number) => void
  onToggle: (choice: Choice) => void
  onReset: () => void
  onNext: () => void
  onResults: () => void
}

export function Ballot({ onPublic, media, period, index, answers, onIndex, onToggle, onReset, onNext, onResults }: BallotProps) {
  const [needsChoice, setNeedsChoice] = useState(false)
  const [query,setQuery] = useState('')
  const matches = new Set(filterMedia(media,query))
  const list = useRef<HTMLOListElement>(null)
  useEffect(()=>{
    const parent = list.current
    const target = parent?.querySelector<HTMLElement>('[aria-current]')
    if (!parent || !target || query || media.length<=8) return
    const rect = target.getBoundingClientRect(), box = parent.getBoundingClientRect()
    if(rect.left < box.left || rect.right > box.right) parent.scrollLeft += rect.left - box.left - 20
    if(rect.top < box.top || rect.bottom > box.bottom) parent.scrollTop += rect.top - box.top - 20
  },[index,query,media])
  const titleRef = useRef<HTMLHeadingElement>(null)
  const movedByNext = useRef(false)

  const current = media[index]
  const chosen: readonly Choice[] = (current && answers[current.id]) ?? []
  const hasAnswer = chosen.length > 0
  const isLast = index === media.length - 1

  useEffect(() => {
    setNeedsChoice(false)
    if (!movedByNext.current) return
    movedByNext.current = false
    // 換下一家後，讓鍵盤與螢幕閱讀器從新的媒體名稱接續
    titleRef.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [index])

  if (!current) return null

  const toggle = (choice: Choice) => {
    setNeedsChoice(false)
    onToggle(choice)
  }

  const next = () => {
    if (!hasAnswer) {
      setNeedsChoice(true)
      return
    }
    setQuery('')
    movedByNext.current = !isLast
    onNext()
  }

  return (
    <main className="ballot">
      <aside className="ballot-side">
        <nav aria-label="媒體清單">
          <p className="ballot-heading">這次的 {media.length} 家媒體</p>
          {media.length>8 && <input type="search" aria-label="搜尋作答媒體" className="ballot-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜尋媒體或簡稱"/>}
          <ol ref={list} className="ballot-list" data-many={media.length>8 || undefined}>
            {media.map((item, position) => {
              if (!matches.has(item)) return null
              const choices = answers[item.id] ?? []
              const skipped = choices.includes('skip')
              const status = choices.length ? describe(choices) : '尚未作答'
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="ballot-station"
                    data-done={choices.length > 0 || undefined}
                    aria-current={position === index ? 'true' : undefined}
                    onClick={() => {setQuery(''); onIndex(position)}}
                  >
                    <span className="sr-only">{position + 1}</span>
                    <MediaMark media={item} />
                    <span className="ballot-station-text">
                      <span className="ballot-station-name">{item.name}</span>
                      <span className="ballot-station-status">
                        {directions.filter((option) => choices.includes(option.id)).map((option) => (
                          <i key={option.id} className="ballot-swatch" data-choice={option.id} aria-hidden="true" />
                        ))}
                        {status}
                      </span>
                    </span>
                    <span className="ballot-station-mark" aria-hidden="true">
                      {skipped ? <Minus size={16} strokeWidth={3} /> : choices.length ? <Check size={16} strokeWidth={3} /> : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {query && !matches.size && <p role="status">沒有符合的媒體</p>}
        </nav>
        <button type="button" className="btn ballot-overview" onClick={onResults}>先看總覽</button>
      </aside>

      <article className="ballot-sheet" aria-labelledby="ballot-media">
        <header className="ballot-head">
          <div className="ballot-head-text">
            <h1 id="ballot-media" ref={titleRef} tabIndex={-1}>
              <MediaMark media={current} />{current.name}
            </h1>
            {current.aliases.length > 0 && <p>也稱：{current.aliases.join('、')}</p>}
            <p>{current.scope}</p>
            <SourceLinks id={current.id} period={period}/>
            <a href={current.url} target="_blank" rel="noopener noreferrer">
              官方網站
              <ExternalLink size={15} aria-hidden="true" />
              <span className="sr-only">（{current.name}，另開新分頁）</span>
            </a>
            {location.protocol!=='file:' && <button type="button" className="ballot-public" onClick={onPublic}><Users size={14}/>查看讀者分布</button>}
          </div>
          <Radio position={index} total={media.length} />
        </header>

        <div className="ballot-body">
          <div className="ballot-question">
            <p className="ballot-period">觀察期間：{period}</p>
            <h2>{QUESTION}</h2>
          </div>

          <section aria-labelledby="ballot-directions">
            <h3 id="ballot-directions" className="ballot-heading">看到的方向 <small>可複選</small></h3>
            <div className="ballot-grid">
              {directions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="ballot-option"
                  data-choice={option.id}
                  aria-pressed={chosen.includes(option.id)}
                  onClick={() => toggle(option.id)}
                >
                  <span className="ballot-option-label">
                    <i className="ballot-swatch" data-choice={option.id} aria-hidden="true" />
                    {option.label}
                  </span>
                  <span className="ballot-option-mark" aria-hidden="true">
                    {chosen.includes(option.id) && <Check size={14} strokeWidth={3.5} />}
                  </span>
                  <span className="ballot-option-description">{option.description}</span>
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="ballot-situations">
            <h3 id="ballot-situations" className="ballot-heading">或是這些情況 <small>擇一，會取代其他選擇</small></h3>
            <div className="ballot-grid">
              {situations.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="ballot-option"
                  data-choice={option.id}
                  aria-pressed={chosen.includes(option.id)}
                  onClick={() => toggle(option.id)}
                >
                  <span className="ballot-option-label">
                    {option.label}
                  </span>
                  <span className="ballot-option-mark" aria-hidden="true">
                    {chosen.includes(option.id) && <Check size={14} strokeWidth={3.5} />}
                  </span>
                  <span className="ballot-option-description">{option.description}</span>
                </button>
              ))}
            </div>
          </section>

          <p className="ballot-privacy">
            <LockKeyhole size={16} aria-hidden="true" />
            <span>未儲存也未提交的回答只留在本頁。Lean 不會用它推斷你的政治立場。</span>
          </p>
        </div>

        <footer className="ballot-actions">
          <div className="ballot-status">
            <p role="status" data-alert={needsChoice || undefined}>
              {needsChoice
                ? '請先選一個描述，或按「略過這家」。'
                : !hasAnswer
                  ? '尚未作答'
                  : chosen.includes('skip') ? '已略過這家' : `已選：${describe(chosen)}`}
            </p>
            {hasAnswer && (
              <button type="button" className="ballot-reset" onClick={() => { onReset(); titleRef.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }) }}>
                <RotateCcw size={15} aria-hidden="true" />
                清除這家
              </button>
            )}
          </div>
          <button type="button" className="btn" aria-pressed={chosen.includes('skip')} onClick={() => toggle('skip')}>
            <SkipForward size={18} aria-hidden="true" />
            略過這家
          </button>
          <button type="button" className="btn btn-primary" onClick={next}>
            {isLast ? '完成，看總覽' : '下一家'}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </footer>
      </article>
    </main>
  )
}
