import { useState } from 'react'
import { ArrowRight, ChevronDown, CircleUserRound, Layers, Search } from 'lucide-react'
import { Wordmark } from '../art/Art'
import { observationPeriod } from '../model'
import { bundle, Logo, matchesMedia, media } from './Logo'
import { LiveAccount } from './LiveAccount'
import { PublicResults, ScalePublic, TierCommunity } from './TierPublic'
import { paleMarks } from './scalePoster'
import type { Ratings } from './scale'
import './LiveHome.css'

type Drafts = { answers: Ratings; period: string; ratings: Record<string, number> }

function Management({ answers, period, ratings }: Drafts) {
  return (
    <details className="dh-manage">
      <summary>
        <CircleUserRound size={17} aria-hidden />
        帳號與送件
        <ChevronDown size={15} aria-hidden />
      </summary>
      <div>
        <b>自願提交與撤回</b>
        <ScalePublic answers={answers} period={period} />
        <TierCommunity ratings={ratings} />
        <LiveAccount />
      </div>
    </details>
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
      <Management answers={{}} ratings={{}} period={observationPeriod()} />
    </main>
  )
}

function Mark({ item }: { item: (typeof media)[number] }) {
  const [missing, fail] = useState(false)
  const mark = bundle.rows.find((row) => row.id === item.id)?.wordmark
  return mark && !missing ? (
    <img
      alt={item.name}
      className="dh-mark"
      src={mark}
      data-pale={paleMarks.has(item.id)}
      onError={() => fail(true)}
    />
  ) : (
    <span>
      <Logo media={item} size={25} />
      {item.name}
    </span>
  )
}

export function LiveHome({
  start,
  initialTier,
  ...drafts
}: Drafts & { initialTier: boolean; start: (tier: boolean, key?: string) => void }) {
  const [tier, choose] = useState(initialTier)
  const [query, search] = useState('')
  const [all, expand] = useState(false)
  const count = Object.values(tier ? drafts.ratings : drafts.answers).filter(
    (x) => typeof x === 'number',
  ).length
  const scope = tier ? 'tier' : 'scale'
  const matches = media.filter((item) => matchesMedia(item, query))
  const visible = all || query ? matches : matches.slice(0, 12)
  return (
    <main className="dh-home" data-mode={scope}>
      <header className="pl-row">
        <span aria-label="Lean" role="img">
          <Wordmark />
        </span>
        <Management {...drafts} />
      </header>
      <section className="dh-hero">
        <div>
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
        <button className="dh-play" onClick={() => start(tier)}>
          {count ? '繼續玩' : '開始玩'}
          <small>{count ? '已評 ' + count + ' 家' : tier ? '排評價' : '看立場'}</small>
          <ArrowRight aria-hidden />
        </button>
      </section>
      <section className="tp-community dh-results" aria-label="公開統計" data-scope={scope}>
        <PublicResults key={scope} scope={scope} start={(key) => start(tier, key)} />
      </section>
      <section className="dh-directory">
        <div className="pl-row">
          <h2>
            挑一家玩 <small>{media.length} 家</small>
          </h2>
          <label>
            <Search size={17} aria-hidden />
            <input
              type="search"
              aria-label="搜尋媒體"
              placeholder="搜尋媒體"
              value={query}
              onChange={(event) => search(event.target.value)}
            />
          </label>
        </div>
        <div className="dh-grid">
          {visible.map((item) => (
            <button
              key={item.id}
              aria-label={item.name}
              title={item.name}
              onClick={() => start(tier, item.id)}
            >
              <Mark item={item} />
            </button>
          ))}
        </div>
        {!matches.length && <p role="status">找不到符合的媒體</p>}
        {!all && !query && visible.length < media.length && (
          <button className="pl-link dh-more" onClick={() => expand(true)}>
            顯示全部 {media.length} 家 <ChevronDown size={16} />
          </button>
        )}
      </section>
    </main>
  )
}
