import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
  CircleUserRound,
  Layers,
  Menu,
  Search,
  SlidersHorizontal,
  X,
  Check,
  CircleHelp,
  Moon,
  Sun,
  ArrowUpRight,
} from 'lucide-react'
import { Wordmark } from '../art/Art'
import { InstallApp } from '../InstallApp'
import { LIVE_DAYS } from '../liveContract'
import { observationPeriod, type Media } from '../model'
import { bundle, Logo, matchesMedia, media } from './Logo'
import { outsideSheet } from './FriendResults'
import { readRound } from '../round'
import { LiveAccount } from './LiveAccount'
import { useLiveSession } from './LiveSubmission'
import { ScalePublic, TierCommunity } from './TierPublic'
import { Comparisons, SummaryChart, useLiveChart } from './LiveCharts'
import { ReferencePocket } from './ReferencePocket'
import { useSheetBack } from './useSheetBack'
import { paleMarks } from './scalePoster'
import { roundSize } from './outletRound'
import type { Ratings } from './scale'
import './LiveHome.css'

type Drafts = { answers: Ratings; period: string; ratings: Record<string, number> }
type HomeProps = Drafts & {
  friends: (tier: boolean, ids?: string[]) => void
  initialTier: boolean
  roundIds?: string[]
  roundComplete?: boolean
  otherRoundComplete?: boolean
  start: (tier: boolean, key?: string, ids?: string[]) => void
}
const external = { target: '_blank', rel: 'noopener noreferrer' }
const repo = 'https://github.com/skyhong2002/lean'
const panels = {
  sources: '來源對照',
  menu: '導覽選單',
  pick: '挑選媒體',
  guide: '玩法與資料來源',
  manage: '我的提交與撤回',
}
type Panel = keyof typeof panels
const defaultIds = media.slice(0, roundSize).map((m) => m.id)
function Surface({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    // Consume old panel links before the dialog adds its Back entry. Otherwise
    // returning from a game opens the already-dismissed dialog again.
    if (linkedPanel() && !history.state?.leanPlaySheet)
      window.history.replaceState(history.state, '', location.pathname + location.search)
  }, [])
  useSheetBack(true, close)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className="dh-dialog"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (outsideSheet(e)) close()
      }}
    >
      <div className="pl-row pl-head">
        <b>{title}</b>
        <button aria-label={'關閉' + title} onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

function Management({ answers, period, ratings }: Drafts) {
  return (
    <div className="dh-manage">
      <ScalePublic answers={answers} period={period} />
      <TierCommunity ratings={ratings} />
      <LiveAccount />
    </div>
  )
}

export function MissingDeck() {
  return (
    <main className="dh-offline">
      <Wordmark />
      <h1>暫時讀不到媒體名單</h1>
      <button className="pl-btn pl-main" onClick={() => location.reload()}>
        重新載入
      </button>
      <h2>我的提交與撤回</h2>
      <Management answers={{}} ratings={{}} period={observationPeriod()} />
    </main>
  )
}

function Mark({ item }: { item: Media }) {
  const [missing, fail] = useState(false)
  const logo = bundle.rows.find((row) => row.id === item.id)?.wordmark
  return logo && !missing ? (
    <img
      alt={item.name}
      className="dh-mark"
      src={logo}
      data-pale={paleMarks.has(item.id)}
      onError={() => fail(true)}
    />
  ) : (
    <span className="dh-fallback">
      <Logo media={item} size={25} />
      {item.name}
    </span>
  )
}

function find(query: string, item: Media) {
  const key = query.trim().toLowerCase()
  return (
    matchesMedia(item, key) ||
    new URL(item.url).hostname.includes(key) ||
    bundle.channels[item.id]?.some((channel) => channel.title.toLowerCase().includes(key))
  )
}
function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="dh-search">
      <Search size={18} aria-hidden />
      <input
        type="search"
        aria-label="搜尋媒體、網域或頻道"
        placeholder="搜尋媒體"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
function Pick({
  ids,
  done,
  start,
}: {
  ids: string[]
  done: (id: string) => boolean
  start: (ids: string[]) => void
}) {
  const [selected, set] = useState(ids)
  const [query, search] = useState('')
  const [filter, choose] = useState('全部')
  const filters = ['全部', '還沒評', '已評', ...(bundle.ranked.length ? ['排行內'] : []), '已選']
  const matches = media.filter(
    (item) =>
      find(query, item) &&
      (filter === '全部' ||
        (filter === '還沒評' && !done(item.id)) ||
        (filter === '已評' && done(item.id)) ||
        (filter === '排行內' && bundle.ranked.includes(item.id)) ||
        (filter === '已選' && selected.includes(item.id))),
  )
  return (
    <div className="dh-picker">
      <SearchBox value={query} onChange={search} />
      <div className="dh-filters" role="group" aria-label="篩選媒體">
        {filters.map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => {
              choose(f)
              if (f === '已選') search('')
            }}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="pl-row">
        <span role="status">{matches.length} 家</span>
        <button
          className="pl-link"
          disabled={!matches.length}
          onClick={() => set([...new Set([...selected, ...matches.map((m) => m.id)])])}
        >
          全選符合項目
        </button>
        <button className="pl-link" disabled={!selected.length} onClick={() => set([])}>
          清空
        </button>
      </div>
      <div className="dh-picklist">
        {!matches.length && <p role="status">沒有符合的媒體</p>}
        {matches.map((item) => (
          <button
            key={item.id}
            aria-pressed={selected.includes(item.id)}
            onClick={() =>
              set(
                selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id],
              )
            }
          >
            <Logo media={item} size={28} />
            <span>
              {item.name}
              <small>{new URL(item.url).hostname.replace(/^www\./, '')}</small>
            </span>
            {done(item.id) && <small>已評</small>}
            <i>{selected.includes(item.id) && <Check size={16} aria-hidden />}</i>
          </button>
        ))}
      </div>
      <button className="pl-btn pl-main" disabled={!selected.length} onClick={() => start(selected)}>
        {selected.length ? '玩這 ' + selected.length + ' 家' : '請先挑選媒體'} <ArrowRight size={18} />
      </button>
    </div>
  )
}

function Sources() {
  const [query, search] = useState('')
  const found = media.filter((item) => find(query, item))
  return (
    <div className="dh-source-list">
      <SearchBox value={query} onChange={search} />
      <p className="pl-muted">可查媒體、網域或頻道。網站雷達排行僅用於選材，不影響票數。</p>
      {!found.length && <p role="status">查無符合的媒體。</p>}
      {found.map((item) => {
        const channels = bundle.channels[item.id] ?? []
        return (
          <article key={item.id}>
            <div className="pl-row">
              <Logo media={item} size={24} />
              <b>{item.name}</b>
              {bundle.ranked.includes(item.id) && <small>排行內</small>}
            </div>
            <a href={item.url} {...external}>
              {new URL(item.url).hostname} <ArrowUpRight size={13} />
            </a>
            <span>{channels.length ? 'YouTube' : '尚無對應頻道資料'}</span>
            {channels.map((channel) => (
              <a
                key={channel.youtubeId}
                href={'https://www.youtube.com/channel/' + encodeURIComponent(channel.youtubeId)}
                {...external}
              >
                {channel.title} <ArrowUpRight size={13} />
              </a>
            ))}
          </article>
        )
      })}
    </div>
  )
}
function Guide({ manage, sources }: { manage: () => void; sources: () => void }) {
  return (
    <div className="dh-guide">
      <h3>怎麼玩</h3>
      <p>
        「媒體立場」按近 28
        天對政治報導的印象，從偏藍到偏綠選一格。中間是多方並陳。沒把握可以略過，或先看題卡的同題報導。
      </p>
      <p>「從夯到拉」評的是你對整家媒體的喜好。兩種都能自選名單、改答、做圖卡和朋友比對。</p>
      <h3>統計怎麼算</h3>
      <p>
        每個 Google 帳號在每種玩法、每家媒體只計最近 {LIVE_DAYS}{' '}
        天內最後一次提交的評分。柱高對應筆數，各家色條為該級筆數除以該家總筆數。評五家就有五筆，略過不計。
      </p>
      <p>
        提交後立即計入，頁面開啟時每 5
        秒更新。兩種玩法分開統計，流量不加權。自願參與的結果會隨樣本改變，無法代表全體民意。
      </p>
      <h3>隱私與撤回</h3>
      <p>
        匿名試玩和產生圖卡都不會送出評分。提交須以 Google 登入並另行同意，評分會連結帳號，最多保存 {LIVE_DAYS}{' '}
        天。公開圖表不列姓名，從第一筆就能看到統計，人少時仍可能從變化推知你的選擇。
      </p>
      <p>
        在「我的提交」可撤回各玩法的全部評分。撤回立即移除評分。防止舊分頁覆寫的版本紀錄不含選項，最晚在原保留期限屆滿時移除。已分享的副本無法收回。舊版匿名回答請用原瀏覽器另行撤回。
      </p>
      <button className="pl-btn" onClick={manage}>
        我的提交與撤回 <ArrowRight size={15} />
      </button>
      <h3>媒體來源</h3>
      <p>
        本頁名單來自
        <a href="https://tag.observe.tw/" {...external}>
          新文易數
        </a>
        。
        {bundle.ranked.length > 0 && (
          <>
            可篩選
            <a href="https://site.observe.tw/" {...external}>
              網站雷達
            </a>
            新聞排行前 30 名對應的媒體。
          </>
        )}
        搜尋也可用網域或已對應的
        <a href="https://youtube.observe.tw/" {...external}>
          有影
        </a>
        頻道名稱。
      </p>
      <p>圖示和字標歸原權利人。AI 參考只分析指定議題的報導全文，不會取得你的答案，判讀不計入讀者票數。</p>
      <button className="pl-btn" onClick={sources}>
        來源對照 <ArrowRight size={15} />
      </button>
      <a href="/api/media" {...external}>
        排行與頻道原始資料 <ArrowUpRight size={14} />
      </a>
    </div>
  )
}
const system = matchMedia('(prefers-color-scheme: dark)')
let manual = false
function syncTheme() {
  if (!manual) document.documentElement.dataset.theme = system.matches ? 'dark' : 'light'
}
syncTheme()
system.addEventListener('change', syncTheme)
function ThemeToggle() {
  const [dark, set] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    const update = () => set(document.documentElement.dataset.theme === 'dark')
    system.addEventListener('change', update)
    return () => system.removeEventListener('change', update)
  }, [])
  const Icon = dark ? Sun : Moon
  return (
    <button
      className="pl-icon"
      aria-label={dark ? '切換淺色模式' : '切換深色模式'}
      onClick={() => {
        manual = true
        document.documentElement.dataset.theme = dark ? 'light' : 'dark'
        set(!dark)
      }}
    >
      <Icon size={19} />
    </button>
  )
}

function linkedPanel(): Panel | undefined {
  if (/^#guide(?:-|$)/.test(location.hash)) return 'guide'
  if (location.hash === '#sources') return 'sources'
  if (location.hash === '#/withdraw' || location.hash === '#/contribute') return 'manage'
}

export function LiveHome({
  friends,
  initialTier,
  roundIds,
  roundComplete,
  otherRoundComplete,
  start,
  ...drafts
}: HomeProps) {
  const [tier, choose] = useState(initialTier)
  const [panel, open] = useState<Panel | undefined>(linkedPanel)
  useEffect(() => {
    const follow = (event: HashChangeEvent) => {
      // popstate may have already opened and consumed this link.
      if (event.newURL === location.href) open(linkedPanel())
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  const invite = !roundIds && location.hash.startsWith('#/contribute/') ? readRound(location.hash) : undefined
  const validInvite =
    invite?.length && invite.every((id) => media.some((item) => item.id === id)) ? invite : undefined
  const [query, search] = useState('')
  const [limit, expand] = useState(12)
  const directory = useRef<HTMLElement>(null)
  const { session, failed, retry } = useLiveSession()
  const chart = useLiveChart(tier ? 'tiers' : 'scale')
  const ids = roundIds ?? validInvite ?? defaultIds
  const done = (id: string) => typeof (tier ? drafts.ratings : drafts.answers)[id] === 'number'
  const count = ids.filter(done).length
  const complete = roundIds && (tier === initialTier ? roundComplete : otherRoundComplete)
  const matches = media.filter((item) => find(query, item))
  function toList() {
    open(undefined)
    requestAnimationFrame(() => {
      directory.current?.scrollIntoView()
      directory.current?.querySelector('input')?.focus({ preventScroll: true })
    })
  }
  const sources = () => open('sources')
  const guide = () => open('guide')
  const manage = () => open('manage')
  const navigation = (
    <>
      <button
        onClick={() => {
          open(undefined)
          window.scrollTo(0, 0)
        }}
      >
        讀者統計
      </button>
      <button onClick={toList}>媒體名單</button>
      <button onClick={() => friends(tier, validInvite)}>朋友對照</button>
      <button onClick={sources}>來源對照</button>
      <button onClick={guide}>玩法與說明</button>
    </>
  )
  const account = failed ? (
    <button onClick={retry}>重試登入狀態</button>
  ) : session?.user ? (
    <a href="/previous/#/history" {...external} className="dh-identity">
      <CircleUserRound size={17} />
      <span>{session.user.name}</span>
    </a>
  ) : session?.google ? (
    <a href="/auth/google" {...external} className="dh-identity">
      Google 登入
    </a>
  ) : (
    <a href="/previous/#/history" {...external} className="dh-identity">
      帳號
    </a>
  )
  return (
    <div className="dh-home" data-mode={tier ? 'tier' : 'scale'}>
      <header className="dh-header">
        <div className="dh-wrap">
          <button className="dh-brand" aria-label="Lean 首頁" onClick={() => window.scrollTo(0, 0)}>
            <Wordmark />
          </button>
          <nav aria-label="主要導覽">{navigation}</nav>
          <button className="pl-icon" aria-label="搜尋所有媒體" onClick={toList}>
            <Search size={19} />
          </button>
          <ThemeToggle />
          <button className="dh-mine" aria-haspopup="dialog" onClick={manage}>
            我的提交
          </button>
          {account}
          <button aria-label="開啟導覽選單" className="pl-icon dh-menu" onClick={() => open('menu')}>
            <Menu size={22} />
          </button>
        </div>
      </header>
      <main className="dh-wrap">
        <div className="dh-hero">
          <h1>大家眼中的媒體</h1>
          <div className="dh-options" role="group" aria-label="統計與玩法">
            <button aria-pressed={!tier} onClick={() => choose(false)}>
              <i aria-hidden />
              媒體立場
            </button>
            <button aria-pressed={tier} onClick={() => choose(true)}>
              <Layers size={17} aria-hidden />
              從夯到拉
            </button>
          </div>
        </div>
        <div className="dh-lead">
          <section className="dh-launch" aria-label="這一輪的媒體">
            {invite && (
              <p role="status">{validInvite ? '朋友邀請的媒體名單' : '邀請名單已失效，以下為建議名單'}</p>
            )}
            <div className="dh-deck" aria-hidden>
              {ids.slice(0, roundSize).map((id) => (
                <div key={id}>
                  <Mark item={media.find((m) => m.id === id)!} />
                </div>
              ))}
              {ids.length > roundSize && <b>+{ids.length - roundSize}</b>}
            </div>
            <div className="dh-actions">
              <button className="dh-play" onClick={() => start(tier, undefined, validInvite)}>
                {complete ? '本輪結果' : roundIds ? '繼續玩' : '開始玩'}
                <small>{count ? '已評 ' + count + ' / ' + ids.length : ids.length + ' 家'}</small>
                <ArrowRight aria-hidden size={21} />
              </button>
              <button className="dh-pick" onClick={() => open('pick')}>
                <SlidersHorizontal size={17} aria-hidden />
                自選媒體
              </button>
            </div>
          </section>
          <SummaryChart chart={chart} explain={guide} />
        </div>
        {!!chart.rows.length && (
          <Comparisons key={chart.kind} chart={chart} rate={(id) => start(tier, id, [id])} />
        )}
        {!tier && <ReferencePocket rate={(id) => start(false, id, [id])} />}
        <section className="dh-directory" ref={directory}>
          <div className="pl-row">
            <h2>
              挑一家評 <small>{media.length} 家</small>
            </h2>
            <SearchBox
              value={query}
              onChange={(v) => {
                search(v)
                expand(12)
              }}
            />
          </div>
          <div className="dh-grid">
            {matches.slice(0, limit).map((item) => (
              <button
                key={item.id}
                aria-label={item.name + (done(item.id) ? '，已評' : '')}
                title={item.name}
                onClick={() => start(tier, item.id, [item.id])}
              >
                <Mark item={item} />
                {done(item.id) && <Check className="dh-done" size={18} aria-hidden />}
              </button>
            ))}
          </div>
          {!matches.length && <p role="status">找不到符合的媒體</p>}
          {matches.length > limit && (
            <button className="pl-link dh-more" onClick={() => expand(limit + 12)}>
              更多媒體 <ChevronDown size={16} />
            </button>
          )}
        </section>
      </main>
      <footer className="dh-footer">
        <div className="dh-wrap">
          <div className="dh-foot-brand">
            <Wordmark />
            <span>Come Out</span>
          </div>
          <nav aria-label="頁尾導覽">
            <button onClick={guide}>
              <CircleHelp size={15} />
              資料來源與計算方式
            </button>
            <button onClick={manage}>提交與撤回</button>
            <a href="/previous/#/history" {...external}>
              帳號與紀錄
            </a>
            <a href="/previous/#/withdraw" {...external}>
              舊版撤回
            </a>
          </nav>
          <div className="dh-tools">
            <InstallApp />
            <a href={repo} {...external}>
              GitHub
            </a>
            <a href={repo + '/issues'} {...external}>
              回報問題
            </a>
            <button className="pl-icon" aria-label="回到頁首" onClick={() => window.scrollTo(0, 0)}>
              <ArrowUp size={17} />
            </button>
          </div>
        </div>
      </footer>
      {panel && (
        <Surface key={panel} title={panels[panel]} close={() => open(undefined)}>
          {panel === 'menu' && (
            <nav className="dh-mobile">
              {navigation}
              {account}
            </nav>
          )}
          {panel === 'pick' && (
            <Pick
              ids={roundIds ?? validInvite ?? []}
              done={done}
              start={(picked) => start(tier, undefined, picked)}
            />
          )}
          {panel === 'guide' && <Guide manage={manage} sources={sources} />}
          {panel === 'sources' && <Sources />}
          {panel === 'manage' && <Management {...drafts} />}
        </Surface>
      )}
    </div>
  )
}
