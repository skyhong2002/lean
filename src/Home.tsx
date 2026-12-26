import { ArrowRight, Info, Check, ChevronRight, Share2, History, LockKeyhole, Minus } from 'lucide-react'
import { MediaMark } from './art/MediaMark'
import { DirectoryStatus, useMedia } from './live'
import { GuideLink, type Guide } from './Method'
import { summary, type Answers } from './model'
import './home.css'

type HomeProps = {
  period: string
  answers: Answers
  signedIn: boolean
  online: boolean
  onStart: () => void
  onMedia: (index: number) => void
  onResults: () => void
  onAccount: () => void
  onHistory: () => void
  guide: Guide
  onExplore:(page:'studio'|'insights'|'topics')=>void
}

// An original newspaper illustration. All visual elements are decorative.
function PressIllustration() {
  return (
    <svg className="home-press" viewBox="0 0 480 310" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <pattern id="press-halftone" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.1" fill="currentColor" stroke="none" />
        </pattern>
      </defs>
      <ellipse cx="228" cy="277" rx="159" ry="13" fill="url(#press-halftone)" stroke="none" />
      <circle cx="244" cy="149" r="133" fill="var(--brand)" stroke="none" />
      <path d="M35 81h24m-12-12v24m363 93h18m-9-9v18" />
      <g transform="rotate(9 280 151)">
        <rect x="166" y="57" width="187" height="192" rx="8" fill="var(--surface)" />
        <rect x="175" y="47" width="187" height="192" rx="8" fill="var(--surface)" />
        <path d="M306 66h40m-40 11h40m-40 11h40m-40 11h40" />
      </g>
      <g transform="rotate(-9 201 161)">
        <path d="M63 100h42v156H77q-14 0-14-14Z" fill="var(--surface)" />
        <path d="M74 113v124" strokeWidth="2" />
        <path d="M88 53h233v190q0 13-13 13H76q12 0 12-13Z" fill="var(--surface)" />
        <path d="M103 66h204M103 107h204M103 113h204M103 239h204" strokeWidth="2" />
        <path d="M106 80h119m-119 13h86" strokeWidth="8" />
        <path d="M263 79h42m-31 12h31" />
        <path d="M104 128h116v68H104Z" fill="url(#press-halftone)" />
        <path d="m105 172 32-23 22 16 16-11 45 30v12H105Z" fill="var(--subtle)" />
        <circle cx="192" cy="143" r="9" stroke="none" fill="var(--brand)" />
        <path d="M235 130h70m-70 12h58m-58 12h70m-70 12h62m-62 12h70m-70 12h50M104 209h83m-83 11h60m40-11h99m-99 11h87" />
      </g>
      <g transform="rotate(8 345 71)">
        <path d="M302 24h87q17 0 17 17v43q0 17-17 17h-45l-24 21v-21h-18q-17 0-17-17V41q0-17 17-17Z" fill="var(--surface)" />
        <path d="M311 62h.5m33.5 0h.5m33.5 0h.5" strokeWidth="13" />
      </g>
      <g transform="rotate(-9 282 177)">
        <path d="m322 224 60 70q6 7 15-1l7-6q8-7 1-14l-66-64Z" fill="var(--surface)" />
        <path d="m338 245 16-15m-10 22 17-16" />
        <circle cx="281" cy="175" r="70" fill="var(--surface)" />
        <circle cx="281" cy="175" r="59" fill="var(--accent-soft)" />
        <path d="M235 175q46-58 92 0-46 58-92 0Z" fill="var(--surface)" />
        <circle cx="281" cy="175" r="23" fill="var(--brand)" />
        <circle cx="283" cy="175" r="11" fill="currentColor" stroke="none" />
        <circle cx="287" cy="171" r="4" fill="var(--surface)" stroke="none" />
      </g>
      <path d="m52 135-19-7m24-5-13-17m7 44-24 3m395-84 17-13m-17 30 22 1m-33-32 8-20" />
    </svg>
  )
}

export function Home({ period, answers, signedIn, online, onStart, onMedia, onResults, onAccount, onHistory, guide, onExplore }: HomeProps) {
  const {media: MEDIA, live} = useMedia()
  const { answered, skipped, pending } = summary(MEDIA, answers)
  const started = answered.length + skipped.length > 0
  const done = MEDIA.length > 0 && pending.length === 0

  return (
    <main className="lean-home">
      <section className="home-front" aria-labelledby="home-headline">
        <div className="home-lead">
          <h1 id="home-headline">同一家媒體，<br /><em>你</em>看見哪些觀點？</h1>
          <p className="home-summary">回想最近 28 天讀過、聽過或看過的台灣政治新聞。標出你常看到的觀點，做一張自己的媒體觀察圖卡。</p>
          <div className="home-actions">
            <button className="btn btn-primary" disabled={!MEDIA.length} onClick={done ? onResults : onStart}>
              {done ? '查看總覽' : started ? '繼續標註' : '開始標註'} <ArrowRight size={19} aria-hidden="true" />
            </button>
            {started && !done
              ? <button className="home-link" onClick={onResults}>查看總覽 <ChevronRight size={16} aria-hidden="true" /></button>
              : <span>{done ? '仍可修改或清除回答' : '免登入，可隨時略過'}</span>}
          </div>
        </div>
        <PressIllustration />
      </section>

      <section className="home-directory" aria-labelledby="home-directory-heading">
        <div className="home-section-head">
          <h2 id="home-directory-heading">從熟悉的媒體開始</h2>
          <span>觀察期間　{period}</span>
        </div>
        {!MEDIA.length ? <DirectoryStatus/> : <>
        <ul className="home-stations">
          {MEDIA.map((m, index) => {
            const choices = answers[m.id]
            const skip = choices?.includes('skip')
            return (
              <li key={m.id}>
                <button onClick={() => onMedia(index)} type="button">
                  <MediaMark media={m} />
                  <span>
                    <strong>{m.name}</strong>
                    <small>{m.aliases.join(' · ')}</small>
                  </span>
                  {choices?.length ? (
                    <span className="home-done">
                      {skip ? <Minus size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
                      <span className="sr-only">{skip ? '已略過' : '已回答'}</span>
                    </span>
                  ) : <ChevronRight size={16} aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="home-directory-note">
          {started
            ? `已答 ${answered.length} 家，略過 ${skipped.length} 家，尚有 ${pending.length} 家未分類。點選媒體即可改答。`
            : `本期選入 ${MEDIA.length} 家媒體。每家都能查看別名、報導範圍和官方網站，順序不代表排名。`}
        </p>
        {live && <p className="home-directory-note">媒體名稱與圖示取自<a href="https://tag.observe.tw/" target="_blank" rel="noopener noreferrer">新文易數</a>，僅供辨識，權利歸各權利人所有。</p>}
        </>}
      </section>

      <nav className="home-tools" aria-label="延伸探索">
        <button className="btn" onClick={()=>onExplore('studio')}>我的媒體清單 <ArrowRight size={16}/></button>
        <button className="btn" onClick={()=>onExplore('insights')}>媒體規模與認知 <ArrowRight size={16}/></button>
        {online && <button className="btn" onClick={()=>onExplore('topics')}>時事與文章 <ArrowRight size={16}/></button>}
      </nav>
      <section className="home-about"  aria-labelledby="home-about-heading">
        <div className="home-section-head">
          <h2 id="home-about-heading">關於 Lean</h2>
          <a href="#method">資料與計算說明 <Info size={15} aria-hidden="true" /></a>
        </div>
        <div className="home-story">
          <div>
            <h3>你平常怎麼看新聞？</h3>
            <p>Lean 是 Come Out 的媒體認知專案。同一家媒體，有人只看晚間新聞，有人每天讀政治專欄。我們想讓每位讀者都能說出，從自己的閱讀經驗裡看到了什麼。</p>
          </div>
          <div>
            <h3>觀察與認同有什麼不同？</h3>
            <p>你可以看見一種觀點，卻不贊成它。回答時可以複選，也能選「依議題而異」或「接觸不足」。Lean 不會據此推算你的政治立場，或為媒體打分數。</p>
          </div>
          <div>
            <h3>誰會看見我的回答？</h3>
            <p>私人紀錄不會自動納入統計。到總覽挑選想分享的媒體，預覽圖卡後再自行匯出。其他人拿到一般入口連結時，會從空白開始，不會看到你的回答。</p>
          </div>
        </div>
        <div className="home-extras">
          <div>
            <h3><LockKeyhole size={19} aria-hidden="true" />私人紀錄</h3>
            <p>{online
              ? <>未儲存也未提交的回答只留在本頁。{!signedIn && '可以先登入再作答。'}登入後按「儲存這次回答」，才會同步至你的私人紀錄。</>
              : '回答只保留在這個頁面，重新整理或關閉後就會清除。需要留存時，請先從總覽匯出。'}</p>
            {online && <button className="home-link" onClick={signedIn ? onHistory : onAccount}>
              {signedIn ? <><History size={16} aria-hidden="true" /> 查看我的紀錄</> : '登入或註冊'} <ArrowRight size={16} aria-hidden="true" />
            </button>}
          </div>
          <div>
            <h3><Share2 size={19} aria-hidden="true" />分享觀察圖卡</h3>
            <p>到總覽選「製作分享圖卡」，勾選想公開的媒體，再確認預覽。可以下載圖片，也可以複製文字。</p>
            <GuideLink guide={guide} id="share">圖卡會包含哪些內容？ <ArrowRight size={16} aria-hidden="true" /></GuideLink>
          </div>
        </div>
      </section>
    </main>
  )
}
