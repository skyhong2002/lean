import './style.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  GalleryVerticalEnd,
  ListFilter,
  Radio,
  Share2,
  Undo2,
  Users,
  X,
} from 'lucide-react'
import { Wordmark } from '../art/Art'
import { observationPeriod, type Media } from '../model'
import { media, Logo } from './Logo'
import { labels, type Ratings, type Point } from './scale'
import { readInvite } from './duo'
import SlideCard from './SlideCard'
import ScaleBoard from './ScaleBoard'
import ScaleShare from './ScaleShare'
import { VideoReferences } from './VideoReferences'
import { Live } from './Live'
import Invitation from './Invitation'

const tabs = [
  { id: 'pair', name: '同題挑戰', icon: Users },
  { id: 'wall', name: '我的光譜', icon: GalleryVerticalEnd },
  { id: 'live', name: '即時分布', icon: Radio },
] as const
type Tab = (typeof tabs)[number]['id']
const titles = {
  invite: '邀朋友各自填',
  pick: '挑一家媒體',
  result: '交換觀察',
  news: '報導參考',
  clear: '清除本頁草稿',
}
type Panel = keyof typeof titles
const get = (id: string) => media.find((m) => m.id === id)!
const starter = media.slice(0, 3).map((m) => m.id)
const period = observationPeriod()

function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="pl-row pl-head">
        <b>{title}</b>
        <button aria-label="關閉" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

function List({
  items,
  ratings,
  choose,
}: {
  items: readonly Media[]
  ratings: Ratings
  choose: (id: string) => void
}) {
  const [query, filter] = useState('')
  const shown = items.filter((m) =>
    [m.name, m.id, ...m.aliases].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  )
  return (
    <>
      <input
        type="search"
        aria-label="搜尋媒體"
        placeholder="搜尋名稱或簡稱"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      {!shown.length && <p>沒有符合的媒體，請換個名稱。</p>}
      {shown.map((m) => {
        const point = ratings[m.id]
        return (
          <button className="pl-pick" key={m.id} onClick={() => choose(m.id)}>
            <Logo media={m} size={30} />
            <b>{m.name}</b>
            <small>{typeof point === 'number' ? labels[point] : point === 'skip' ? '略過' : '未填'}</small>
            <ArrowRight size={16} />
          </button>
        )
      })}
    </>
  )
}

function Play({ hash }: { hash: string }) {
  const invited = readInvite(hash)
  const [tab, show] = useState<Tab>(hash === '#wall' ? 'wall' : hash === '#live' ? 'live' : 'pair')
  const [source, seed] = useState<string[]>([])
  const [roster, setRoster] = useState(invited.length ? invited : starter)
  const [selected, select] = useState(media.find((m) => roster.includes(m.id))!.id)
  const [jump, locate] = useState(0)
  const [panel, open] = useState<Panel>()
  const [subject, reference] = useState(media[0].id)
  const [selection, retain] = useState<string[]>([])
  const [answers, store] = useState<Ratings>({})
  const [history, record] = useState<{ id: string; before: Ratings[string] }[]>([])
  const [editLive, change] = useState(false)
  const pair = tab === 'pair'
  const items = pair ? media.filter((m) => roster.includes(m.id)) : media
  const current = items.find((m) => m.id === selected) ?? items[0]
  const answered = items.filter((m) => typeof answers[m.id] === 'number')
  const complete = items.every((m) => answers[m.id] !== undefined)
  const last = history.map((h) => items.some((m) => m.id === h.id)).lastIndexOf(true)
  function switchTo(next: Tab) {
    open(undefined)
    change(false)
    show(next)
    retain([])
    scrollTo(0, 0)
  }
  function rate(id: string, value: Point | 'skip') {
    if (answers[id] === value) return
    record([...history, { id, before: answers[id] }])
    store({ ...answers, [id]: value })
    retain(selection.filter((s) => s !== id))
  }
  function undo() {
    if (last < 0) return
    const { id, before } = history[last]
    select(id)
    locate((j) => j + 1)
    store({ ...answers, [id]: before })
    retain(selection.filter((s) => s !== id))
    record(history.filter((_, n) => n !== last))
  }
  function next(id: string) {
    if (editLive) {
      change(false)
      return
    }
    const i = items.findIndex((m) => m.id === id)
    const pending = [...items.slice(i + 1), ...items.slice(0, i)].find((m) => answers[m.id] === undefined)
    if (pending) select(pending.id)
    else open('result')
  }
  const props = {
    media: items,
    current,
    ratings: answers,
    rate,
    select,
    next,
    jumpId: jump,
    news: (id: string) => {
      reference(id)
      open('news')
    },
  }
  const close = () => open(undefined)
  return (
    <main>
      <header className="pl-row pl-top">
        <Wordmark />
        <small>私人試玩</small>
        <button className="pl-link" onClick={() => open('clear')}>
          清除草稿
        </button>
      </header>
      <nav aria-label="玩法">
        {tabs.map(({ id, name, icon: Icon }) => (
          <button key={id} aria-pressed={tab === id} onClick={() => switchTo(id)}>
            <Icon size={16} />
            {name}
          </button>
        ))}
      </nav>
      {hash.startsWith('#pair/') && !invited.length && (
        <p role="alert">邀請無效。請重新取得名單，下方為預設試玩。</p>
      )}
      {tab === 'live' && !editLive ? (
        <>
          <h1>這家媒體，大家怎麼看？</h1>
          <Live
            key={current.id}
            item={current}
            period={period}
            answer={answers[current.id]}
            edit={() => change(true)}
            pick={() => open('pick')}
          />
        </>
      ) : (
        <>
          {pair && (
            <div className="line spread invite">
              <button
                className="line"
                onClick={() => {
                  seed(roster)
                  open('invite')
                }}
              >
                <span className="logos">
                  {items.slice(0, 4).map((m) => (
                    <Logo key={m.id} media={m} size={25} />
                  ))}
                </span>
                {items.length} 家 · 換名單
              </button>
              <button
                className="pl-link"
                onClick={() => {
                  seed(roster)
                  open('invite')
                }}
              >
                <Share2 size={15} />
                傳空白邀請
              </button>
            </div>
          )}
          <h1>
            {pair
              ? '哪一家，我們看得最不一樣？'
              : editLive
                ? '先選一格，再決定要不要送出'
                : '把常看的媒體排在一起'}
          </h1>
          <p className="blurb">近 28 天，你覺得{tab === 'wall' ? '各家' : '這家'}媒體的政治報導偏哪邊？</p>
          {tab === 'wall' ? <ScaleBoard {...props} /> : <SlideCard {...props} />}
          <p className="pl-muted pl-caption">
            {pair
              ? '作答後自動換下一家。不想選就按「略過」。'
              : editLive
                ? '選完回到分布，勾選同意才會送出。'
                : '挑幾家做成圖卡，讓朋友猜哪兩家最接近。'}
          </p>
          {editLive ? (
            <button className="pl-btn wide" onClick={() => change(false)}>
              回到分布
            </button>
          ) : (
            <div className="pl-row pl-dock">
              <button className="pl-link" disabled={last < 0} onClick={undo}>
                <Undo2 size={16} />
                復原
              </button>
              <button className="pl-link" onClick={() => open('pick')}>
                <ListFilter size={16} />
                已填 {answered.length} / {items.length}
              </button>
              <button className="pl-btn pl-main" onClick={() => open('result')}>
                {complete && <Check size={16} />}
                {pair ? '交換觀察' : '做圖卡'}
              </button>
            </div>
          )}
        </>
      )}
      <footer>
        觀察期間 {period}
        <br />
        中間表示兩邊相近。看得少或難判斷可以略過。
        <br />
        草稿只存本頁，重整即清除。三種玩法共用草稿。
        <br />
        填的是你對報導的印象，Lean 不推論你的政治立場。
      </footer>
      {panel && (
        <Sheet key={panel} title={titles[panel]} close={close}>
          {panel === 'invite' && (
            <Invitation
              initial={source}
              start={(ids) => {
                setRoster(ids)
                select(media.find((m) => ids.includes(m.id) && answers[m.id] === undefined)?.id ?? ids[0])
                switchTo('pair')
              }}
            />
          )}
          {panel === 'result' && (
            <>
              {pair && !complete ? (
                <>
                  <p>先各自填完名單，不熟的可略過。再選想分享的回答，交換文字卡來比對。</p>
                  <button className="pl-btn wide" onClick={close}>
                    繼續填寫
                  </button>
                </>
              ) : (
                <>
                  <ScaleShare
                    media={items}
                    ready={pair && complete}
                    period={period}
                    ratings={answers}
                    selection={selection}
                    retain={retain}
                    close={close}
                  />
                  {selection.length > 0 && (
                    <button
                      className="pl-btn wide"
                      onClick={() => {
                        seed(selection)
                        open('invite')
                      }}
                    >
                      用名單邀請朋友，先不傳答案
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {panel === 'pick' && (
            <List
              items={items}
              ratings={answers}
              choose={(id) => {
                select(id)
                locate((j) => j + 1)
                close()
              }}
            />
          )}
          {panel === 'news' && (
            <>
              <h2>{get(subject).name}</h2>
              <p>{get(subject).scope}</p>
              <VideoReferences id={subject} period={period} />
              <a className="pl-btn" href={get(subject).url} target="_blank" rel="noreferrer noopener">
                另開媒體網站看報導
              </a>
              <button className="pl-link" onClick={close}>
                繼續填寫
              </button>
            </>
          )}
          {panel === 'clear' && (
            <>
              <p>會清除本頁的作答和圖卡選擇。送到即時分布的回覆，要在「即時分布」選擇該家媒體撤回。</p>
              <button
                className="pl-btn"
                onClick={() => {
                  store({})
                  retain([])
                  record([])
                  select(items[0].id)
                  close()
                }}
              >
                確認清除草稿
              </button>
            </>
          )}
        </Sheet>
      )}
    </main>
  )
}
const root = createRoot(document.getElementById('root')!)
function render() {
  root.render(<Play key={location.hash} hash={location.hash} />)
}
window.addEventListener('hashchange', render)
render()
