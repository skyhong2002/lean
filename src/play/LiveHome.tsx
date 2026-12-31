import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Images,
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
import { bundle, Logo, matchesMedia, media, recommended } from './Logo'
import { outsideSheet } from './FriendResults'
import { playInvite } from './roundInvite'
import { readRound } from '../round'
import { LiveAccount, LiveProfile } from './LiveAccount'
import { PrivateCard } from './PrivateCard'
import { LiveReview, SavedEditor, useLiveSession, type SavedRatings } from './LiveSubmission'
import ScaleShare from './ScaleShare'
import { TierPreview } from './TierList'
import { tierTheme } from './tierPoster'
import type { PosterFormat } from './scalePoster'
import { LegacyReceipts } from './TierPublic'
import { barMinimum, Comparisons, SummaryChart, useLiveChart } from './LiveCharts'
import { ReferencePocket } from './ReferencePocket'
import { useSheetBack } from './useSheetBack'
import { paleMarks } from './scalePoster'
import { shortNames, surveyURL } from './outletRound'
import type { Ratings } from './scale'
import './LiveHome.css'

type Drafts = { answers: Ratings; ratings: Record<string, number> }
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
  manage: '我的圖卡與提交',
}
type Panel = keyof typeof panels
const featured = recommended.map((id) => media.find((item) => item.id === id)!)
const directoryMedia = featured.length ? featured : media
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

function AccountPoster({ kind, answers }: SavedRatings) {
  // Never inherit a signature, a choice of outlets or a theme from a local draft.
  const [theme, setTheme] = useState(tierTheme)
  const [format, setFormat] = useState<PosterFormat>()
  const [logos, setLogos] = useState(true)
  const [ids] = useState(() => Object.keys(answers))
  const [full, setFull] = useState(() => new Set(ids))
  const [selection, select] = useState<string[]>()
  const [previous, restore] = useState<string[]>([])
  return kind === 'tiers' ? (
    <TierPreview inline ratings={answers} />
  ) : (
    <ScaleShare
      round={ids}
      ratings={answers}
      period={observationPeriod()}
      selection={selection}
      previous={previous}
      retain={(next, before) => {
        select(next)
        restore(before)
      }}
      format={format}
      setFormat={setFormat}
      theme={theme}
      setTheme={setTheme}
      logos={logos}
      setLogos={setLogos}
      full={full}
      setFull={setFull}
    />
  )
}

function ModeSwitch({
  tier,
  choose,
  managing = false,
}: { tier: boolean; choose: (tier: boolean) => void; managing?: boolean }) {
  return (
    <div
      className={managing ? 'reader-tabs' : 'dh-options'}
      role="group"
      aria-label={managing ? '圖卡與提交的玩法' : '統計與玩法'}
    >
      <button aria-pressed={!tier} onClick={() => choose(false)}>
        <i aria-hidden />
        媒體立場
      </button>
      <button aria-pressed={tier} onClick={() => choose(true)}>
        <Layers size={17} aria-hidden />
        從夯到拉
      </button>
    </div>
  )
}

function Management({
  answers, ratings, initialTier = false, play, current,
}: Drafts & { initialTier?: boolean; play?: (tier: boolean) => void; current?: (tier: boolean) => boolean }) {
  const auth = useLiveSession()
  const user = auth.session?.user
  const [tier, choose] = useState(initialTier)
  const scope = tier ? 'tier' : 'scale'
  const signedIn = user?.provider === 'google'
  return (
    <div className="dh-manage">
      {user && <LiveProfile user={user} />}
      {user && <ModeSwitch managing tier={tier} choose={choose} />}
      {play && current?.(tier) && (
        <button className="pl-btn dh-current" onClick={() => play(tier)}>
          <Images size={18} aria-hidden /> 本輪圖卡 · {tier ? '從夯到拉' : '媒體立場'}
          <ArrowRight size={17} aria-hidden />
        </button>
      )}
      <div className="tp-community pl-detail" data-scope={scope}>
        <SavedEditor value={AccountPoster}>
          {user && <PrivateCard key={user.id + scope} kind={tier ? 'tiers' : 'scale'} owner={user.id} />}
          <LiveReview
            auth={auth}
            kind={tier ? 'tiers' : 'scale'}
            ratings={tier ? ratings : answers}
            emptyAction={play && (
              <button className="reader-action" onClick={() => play(tier)}>
                開始玩 <ArrowRight size={16} aria-hidden />
              </button>
            )}
          />
        </SavedEditor>
        {(!signedIn || !tier) && <LegacyReceipts scope="scale" />}
        {(!signedIn || tier) && <LegacyReceipts scope="tier" />}
      </div>
      <LiveAccount showHistory={!user} />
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
      <h2>我的圖卡與提交</h2>
      <Management answers={{}} ratings={{}} />
    </main>
  )
}

function Mark({ item }: { item: Media }) {
  const [missing, fail] = useState(false)
  const logo = bundle.rows.find((row) => row.id === item.id)?.wordmark
  // Put the two rows of the verified CNA mark side by side in wide cells.
  if (item.id === 'cna' && logo && !missing && logo.endsWith('?v=6110e595568e')) {
    return (
      <span className="dh-mark dh-cna" role="img" aria-label={item.name}>
        <img src={logo} alt="" onError={() => fail(true)} />
        <img src={logo} alt="" />
      </span>
    )
  }
  return logo && !missing ? (
    <img
      alt={item.name}
      className="dh-mark"
      src={logo}
      data-pale={paleMarks.has(item.id)}
      onError={() => fail(true)}
    />
  ) : (
    <span className="dh-fallback" data-id={item.id}>
      <Logo media={item} size={25} />
      {item.name}
    </span>
  )
}

function Deck({
  ids,
  done,
  play,
}: {
  ids: string[]
  done: (id: string) => boolean
  play: (id: string) => void
}) {
  const rail = useRef<HTMLDivElement>(null)
  const perPage = 10
  const pages = Math.ceil(ids.length / perPage)
  const [page, setPage] = useState(0)
  function scroll(index: number) {
    const el = rail.current!
    el.scrollLeft = index * el.clientWidth
  }
  return (
    <div className="dh-rail" role="group" aria-label="指定起始媒體">
      <div
        className="dh-deck"
        ref={rail}
        onScroll={(event) => {
          const el = event.currentTarget
          if (el.clientWidth) setPage(Math.round(el.scrollLeft / el.clientWidth))
        }}
      >
        {Array.from({ length: pages }, (_, index) => (
          <div className="dh-page" key={index}>
            {ids.slice(index * perPage, (index + 1) * perPage).map((id) => {
              const item = media.find((m) => m.id === id)!
              return (
                <button
                  key={id}
                  onClick={() => play(id)}
                  aria-label={item.name + (done(id) ? '，改答' : '，從這家開始')}
                  title={item.name}
                >
                  <Logo media={item} size={60} />
                  <span className="dh-name">
                    {item.id === 'nownews' ? '今日新聞' : (shortNames[item.name] ?? item.name)}
                  </span>
                  {done(id) && <Check className="dh-done" size={18} aria-hidden />}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      {pages > 1 && (
        <>
          <button
            className="dh-prev"
            aria-label="上一批媒體"
            disabled={!page}
            onClick={() => scroll(page - 1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            className="dh-next"
            aria-label="下一批媒體"
            disabled={page >= pages - 1}
            onClick={() => scroll(page + 1)}
          >
            <ChevronRight size={20} />
          </button>
          <div className="dh-pager" role="status" aria-label="媒體名單頁次">
            <span className="pl-sr">
              第 {page + 1} 頁，共 {pages} 頁
            </span>
            {Array.from({ length: pages }, (_, i) => (
              <i key={i} aria-hidden data-current={i === page} />
            ))}
          </div>
        </>
      )}
    </div>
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
  const [filter, choose] = useState(
    featured.length && ids.every((id) => recommended.includes(id)) ? '精選' : '全部',
  )
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    list.current?.scrollTo(0, 0)
  }, [filter, query])
  function select(next: string[]) {
    set(next)
    if (!next.length && filter === '已選') {
      choose(featured.length ? '精選' : '全部')
      search('')
    }
  }
  const filters = [
    ...(featured.length ? ['精選'] : []),
    '全部',
    ...(media.some((m) => done(m.id)) ? ['還沒評', '已評'] : []),
    '已選',
  ]
  const ordered = [...media.filter((m) => ids.includes(m.id)), ...media.filter((m) => !ids.includes(m.id))]
  const matches = (filter === '精選' ? featured : ordered).filter(
    (item) =>
      find(query, item) &&
      (filter === '精選' ||
        filter === '全部' ||
        (filter === '還沒評' && !done(item.id)) ||
        (filter === '已評' && done(item.id)) ||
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
        <span role="status">已選 {selected.length} 家</span>
        {filter !== '已選' && matches.length > 0 && (
          <button
            className="pl-link"
            disabled={!matches.some((m) => !selected.includes(m.id))}
            onClick={() => set([...new Set([...selected, ...matches.map((m) => m.id)])])}
          >
            全選 {matches.length} 家
          </button>
        )}
        {featured.length > 0 && !query.trim() && selected.some((id) => !recommended.includes(id)) && (
          <button
            className="pl-link"
            onClick={() => {
              set(recommended)
              choose('精選')
              list.current?.scrollTo(0, 0)
            }}
          >
            恢復預設
          </button>
        )}
        <button className="pl-link" disabled={!selected.length} onClick={() => select([])}>
          清空
        </button>
      </div>
      <div className="dh-picklist" ref={list}>
        {!matches.length && <p role="status">沒有符合的媒體</p>}
        {matches.map((item) => (
          <button
            key={item.id}
            aria-label={item.name + (done(item.id) ? '，已評' : '')}
            aria-pressed={selected.includes(item.id)}
            onClick={() =>
              select(
                selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id],
              )
            }
          >
            <Mark item={item} />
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
      <p className="pl-muted">精選取自正常新聞調查與網站雷達新聞前 30 名的交集。排行不影響票數。</p>
      {!found.length && <p role="status">查無符合的媒體。</p>}
      {found.map((item) => {
        const channels = bundle.channels[item.id] ?? []
        return (
          <article key={item.id}>
            <div className="pl-row">
              <Logo media={item} size={24} />
              <b>{item.name}</b>
              {recommended.includes(item.id) && <small>精選</small>}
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
        天內最後一次提交的評分。各家分開計，略過不計。總圖加總各家評分，受參與者選擇的媒體影響。單家滿{' '}
        {barMinimum} 筆才畫比例條，至少一家達到這個筆數才畫總圖的長條。展開各家可看每個選項的票數。
      </p>
      <p>
        提交後立即計入，頁面開啟時每 5
        秒更新。兩種玩法分開統計，流量不加權。自願參與的結果會隨樣本改變，無法代表全體民意。
      </p>
      <h3>隱私與撤回</h3>
      <p>
        訪客製圖不儲存。登入後製圖會自動儲存圖上的評分，每種玩法保留最近一張，最多 {LIVE_DAYS} 天。
        只有自己能查看或刪除圖卡。署名和圖片檔不會上傳。
      </p>
      <p>
        使用 Google 登入時，製圖也會把圖上的評分計入公開統計。評分連結帳號，最多保存 {LIVE_DAYS}{' '}
        天。圖表不列姓名，從第一筆就能看到統計，人少時仍可能從變化推知你的選擇。
      </p>
      <p>
        關閉或重整會清除草稿。可在「我的圖卡」重新製圖或撤回各玩法的全部評分。刪除圖卡不會撤回統計，撤回也不會刪除圖卡。已分享的副本無法收回。舊版匿名回答請用原瀏覽器另行撤回。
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
        。精選採用
        <a href={surveyURL} {...external}>
          正常新聞 2026 年 10 月調查
        </a>
        的媒體與
        <a href="https://site.observe.tw/" {...external}>
          網站雷達
        </a>
        {bundle.month && ' ' + bundle.month.slice(0, 4) + ' 年 ' + Number(bundle.month.slice(4)) + ' 月'}
        新聞流量前 30 名的交集，依流量排序。只比對媒體名稱，不採用調查分數。
      </p>
      <p>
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
  const shared = !roundIds ? playInvite(location.hash) : undefined
  const [tier, choose] = useState(shared?.tier ?? initialTier)
  const [panel, open] = useState<Panel | undefined>(linkedPanel)
  useEffect(() => {
    const follow = (event: HashChangeEvent) => {
      // popstate may have already opened and consumed this link.
      if (event.newURL === location.href) open(linkedPanel())
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  const invite = roundIds
    ? undefined
    : location.hash.startsWith('#/play/')
      ? (shared?.ids ?? [])
      : location.hash.startsWith('#/contribute/')
        ? readRound(location.hash)
        : undefined
  const validInvite =
    invite?.length && invite.every((id) => media.some((item) => item.id === id)) ? invite : undefined
  const [query, search] = useState('')
  const directory = useRef<HTMLElement>(null)
  const { session } = useLiveSession()
  const chart = useLiveChart(tier ? 'tiers' : 'scale')
  const ids = roundIds ?? validInvite ?? recommended
  const rated = (mode: boolean, id: string) => typeof (mode ? drafts.ratings : drafts.answers)[id] === 'number'
  const done = (id: string) => rated(tier, id)
  const count = ids.filter(done).length
  const finished = (mode: boolean) => !!roundIds && !!(mode === initialTier ? roundComplete : otherRoundComplete)
  const hasRatings = (mode: boolean) => ids.some((id) => rated(mode, id))
  const complete = finished(tier)
  const matches = directoryMedia.filter((item) => find(query, item))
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
      <button onClick={toList}>媒體名單</button>
      {!!ids.length && <button onClick={() => friends(tier, validInvite)}>和朋友比</button>}
      <button onClick={guide}>玩法與來源</button>
    </>
  )
  const account = session?.user ? (
    <a href="/previous/#/history" {...external} className="dh-identity">
      <CircleUserRound size={17} />
      <span>{session.user.name}</span>
    </a>
  ) : null
  return (
    <div className="dh-home" data-mode={tier ? 'tier' : 'scale'}>
      <header className="dh-header">
        <div className="dh-wrap">
          <button className="dh-brand" aria-label="Lean 首頁" onClick={() => window.scrollTo(0, 0)}>
            <Wordmark />
          </button>
          <nav aria-label="主要導覽">{navigation}</nav>
          <ThemeToggle />
          <button className="dh-mine" aria-haspopup="dialog" onClick={manage}>
            <Images size={17} aria-hidden /> 我的圖卡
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
          <ModeSwitch tier={tier} choose={choose} />
        </div>
        <div className="dh-lead">
          <section className="dh-launch" aria-label="這一輪的媒體">
            {invite && <p role="status">{validInvite ? '朋友邀請的媒體名單' : '邀請名單已失效'}</p>}
            {ids.length ? (
              <Deck ids={ids} done={done} play={(id) => start(tier, id, ids)} />
            ) : (
              <p role="status">暫無精選名單，請自選媒體</p>
            )}
            <div className="dh-actions">
              {!!ids.length && (
                <button className="dh-play" onClick={() => start(tier, undefined, validInvite)}>
                  {complete ? '本輪結果' : roundIds ? '繼續玩' : '開始玩'}
                  <small>
                    {count || complete ? (
                      <>
                        <span className="dh-count-label">已評 </span>
                        {count}/{ids.length}
                      </>
                    ) : (
                      ids.length + ' 家'
                    )}
                  </small>
                  <ArrowRight aria-hidden size={21} />
                </button>
              )}
              <button className="dh-pick" onClick={() => open('pick')}>
                <SlidersHorizontal size={17} aria-hidden />
                自選媒體
              </button>
            </div>
          </section>
          <SummaryChart chart={chart} explain={guide} />
        </div>
        {!!chart.rows.length && (
          <Comparisons key={chart.kind} chart={chart} done={done} rate={(id) => start(tier, id, [id])} />
        )}
        {!tier && <ReferencePocket rate={(id) => start(false, id, [id])} />}
        <section className="dh-directory" ref={directory}>
          <div className="pl-row">
            <h2>
              挑一家評{' '}
              <small>
                {featured.length ? '精選 ' : ''}
                {directoryMedia.length} 家
              </small>
            </h2>
            <SearchBox value={query} onChange={search} />
          </div>
          <div className="dh-grid">
            {matches.map((item) => (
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
            <button onClick={manage}>帳號、提交與撤回</button>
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
            <Pick ids={ids} done={done} start={(picked) => start(tier, undefined, picked)} />
          )}
          {panel === 'guide' && <Guide manage={manage} sources={sources} />}
          {panel === 'sources' && <Sources />}
          {panel === 'manage' && (
            <Management
              {...drafts}
              initialTier={tier}
              current={(mode) => finished(mode) && hasRatings(mode)}
              play={(mode) => {
                if (finished(mode) && !hasRatings(mode)) start(mode, ids[0], ids)
                else if (ids.length) start(mode, undefined, validInvite)
                else {
                  choose(mode)
                  open('pick')
                }
              }}
            />
          )}
        </Surface>
      )}
    </div>
  )
}
