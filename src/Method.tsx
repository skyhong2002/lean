import { useEffect, useLayoutEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronDown, Info } from 'lucide-react'
import { MediaMark } from './art/MediaMark'
import { DirectoryStatus, useMedia } from './live'
import { OPTIONS } from './model'

// Lean's page notes and full guide share the same explanations, as in
// tag.observe.tw's FooterMethod, MethodNotes and PageOutline (MIT, Sky Hong).
export type Page = 'home' | 'contribute' | 'login' | 'settings' | 'history' | 'ballot' | 'results' | 'share' | 'study' | 'studio' | 'insights' | 'topics' | 'public'
function GuideMedia() {
  const {media,live} = useMedia()
  return <>
    {live ? <p>媒體名稱、圖示版本和頁尾數字取自<a href="https://tag.observe.tw/api/v1/media-stats" target="_blank" rel="noopener noreferrer">新文易數公開資料</a>。頁尾顯示該站過去 24 小時收錄的文章數與發稿媒體數，範圍涵蓋全站，與 Lean 作答人數無關。頁面開啟、切回時及可見期間每分鐘查詢一次，來源約有兩分鐘快取。超過五分鐘的資料不再採用。</p> : <p>本機版採用編輯核對的名單，未連接即時資料。</p>}
    {live && <p><a href="https://site.observe.tw/api/" target="_blank" rel="noreferrer">網站雷達 site.observe.tw（Similarweb 估算）</a>每小時查詢一次，依來源預設月份，整站造訪量可含非新聞內容。<a href="https://youtube.observe.tw/api/" target="_blank" rel="noreferrer">有影儀表板 youtube.observe.tw</a>的頻道歸屬由人工核對。請分辨自製報導、平台選題與其他媒體供稿，跨頻道重播只看一次。名單中尚無可確認頻道的網站仍可依新聞報導回答。</p>}
    <p>別名、官方連結和收錄範圍由 Lean 編輯整理。缺圖時顯示簡稱。作答時不帶入外站的政治分類。點媒體名稱可另開官方網站。</p>
    {!media.length ? <DirectoryStatus/> : <ul className="guide-media">{media.map(item => <li key={item.id}>
      <MediaMark media={item} />
      <div><a href={item.url} target="_blank" rel="noopener noreferrer">{item.name} <ArrowUpRight size={14} aria-hidden="true" /></a>
        <p>{item.scope}</p></div>
    </li>)}</ul>}
  </>
}
const sections = [
  {
    id: 'about', title: '關於 Lean',
    text: '同一家媒體，讀者可能看見不同的觀點。Lean 是 Come Out 的媒體認知專案，讓你根據自己的閱讀經驗，整理一份有時間範圍的觀察。',
    more: <p>你可以同時看到多種觀點，也可能因為新聞主題不同而改變看法。Lean 不會替媒體下永久的評級，也不會根據作答推測你的政黨認同。</p>,
  },
  {
    id: 'media', title: '媒體來源與收錄範圍',
    text: '正式站採用網站雷達「新聞」排行，排除「非台灣」標籤，依台灣月造訪估算選前 30 個網站。逐站核對新文易數與有影新聞頻道，同一品牌只答一次。流量只用來選樣與排序，無法代表全體媒體或判斷立場。',
    more: <>
      <GuideMedia />
    </>,
  },
  {
    id: 'ballot', title: '觀察期間與標註方式',
    text: '每輪從開始作答當天往前算 28 天，含當天，按台灣時間換日。請回想你實際接觸的台灣政治報導。看到的方向可以複選，選擇其他情況或略過會取代原先的選項。',
    more: <>
      <h3>各選項代表什麼？</h3>
      <dl>{OPTIONS.map(o => <div key={o.id}><dt>{o.label}</dt><dd>{o.description}</dd></div>)}</dl>
      <h3>分不出來時怎麼選？</h3>
      <p>如果常看一家媒體的體育新聞，卻很少看它的政治報導，可以選「接觸不足」。如果看過很多報導，仍沒把握怎麼歸類，可以選「有接觸但難判斷」。選「看不出明顯傾向」則表示你已有觀察，沒有看到固定方向。</p>
    </>,
  },
  {
    id: 'results', title: '總覽與家數計算',
    text: '已答、略過和未分類合起來等於本期媒體總數。頁首進度包含已答和略過。複選的媒體會列在多個群組，已答家數只計算一次。「接觸不足」也是一筆回答。',
    more: <p>你可以從總覽點選名稱改答，或按 × 清除該家的本次選擇。</p>,
  },
  {
    id: 'share', title: '圖卡與分享連結',
    text: '圖卡和文字只含你主動勾選的媒體、選項與觀察期間。略過和未分類不會列入。活動連結開啟首頁。同題連結只帶這張圖的媒體名單，讓朋友依自己的閱讀經驗作答。兩種連結都不含答案、帳號或私人紀錄。',
    more: <p>先檢查預覽再下載、複製或交給系統分享。分享到社群後，其他人可能從發文帳號辨認出你。Lean 無法收回已寄出或下載的副本。</p>,
  },
  {
    id: 'account', title: '登入與私人紀錄',
    text: '訪客也可以作答和分享。網站版登入後，在總覽按「儲存這次回答」才會同步這輪的標註與略過項目。換裝置登入同一帳號，從右上角的「作答紀錄」查看、載入或刪除。',
    more: <>
      <h3>登入方式</h3>
      <p>可以用 Google 或帳號密碼登入。兩種方式各自建立帳號，請用相同方式登入以讀取紀錄。帳密註冊不收電子郵件，無法用信箱找回密碼。前往 Google 前請注意，離開本頁會清除未儲存的作答。</p>
      <h3>如何接續與修改？</h3>
      <p>載入舊紀錄會沿用原觀察期間。修改後再次儲存會新增一筆，舊紀錄仍然保留。每個帳號最多 100 筆。重新開始新一輪可在總覽按「全部清除」，這不會刪除已儲存的紀錄。</p>
    </>,
  },
  {
    id: 'privacy', title: '隱私與資料刪除',
    text: '未儲存、未提交的答案只在本頁記憶體中，重新整理或關閉後即清除。已儲存的答案由伺服器端金鑰加密，Lean 服務可以解密以供本人讀取。群體統計另行徵求同意。',
    more: <>
      <h3>帳號會保留哪些資料？</h3>
      <p>帳號密碼登入會保存帳號、密碼驗證資料、顯示名稱與顯示模式。Google 登入使用識別碼和顯示名稱，不保存 Google 信箱和照片。登入 Cookie 有效期為 30 天，在共用裝置上請主動登出。</p>
      <h3>怎麼刪除？</h3>
      <p>「作答紀錄」可逐筆刪除。「帳號設定」裡的「刪除帳號」會移除 Lean 帳號及其全部紀錄，並使所有裝置的登入失效。其他裝置上已經載入的內容與匯出的圖卡仍可能存在。</p>
    </>,
  },
  {
    id: 'community', title: '自願統計與撤回',
    text: '從「貢獻觀察」進入清單或逐家標註，到總覽另外勾選同意並提交。私人紀錄、分享與統計彼此獨立。每次只提交本輪有標註或略過的媒體，含觀察期、版本、選項與自選來源管道，不附帳號。',
    more: <>
      <p>統計在觀察期最後一天收件，可於當日更新。同一瀏覽器保留每期隨機管理憑證，共用者也能管理。即使登出或刪除帳號，統計仍獨立存在。請在原瀏覽器總覽撤回，再清除網站資料。憑證遺失無法找回。伺服器保存至該日台灣零時起 90 天。</p>
      <p>每家至少 20 份才進入人工發布審查。選項有 1 至 4 份勾選或未勾選不足 5 份就隱藏該家。撤回會取消當期發布。已被他人另存的結果無法收回。自願樣本無法代表全民。限流只能降低短時間重送，無法排除多帳號，遇到共用網路誤限請稍後重試。</p>
    </>,
  },
  {
    id: 'preferences', title: '我的媒體清單',
    text: '喜好、推薦、支持、觀點相近與人物報導各自獨立。清單只在本頁使用，切換問題會保留，離開清單會清除。推薦分層不會改動原本作答。',
    more: <p>偏好對照依回答分類，不把不同政治觀點換算成座標。分享前要逐項選擇。</p>,
  },
  {
    id: 'topics', title: '時事與文章',
    text: '新聞動態與同題對照取自新文易數，點標題可看原文。議題作答與盲測只使用編輯核准的題目與取得授權的文章。理解測驗與個人看法分開，略過測驗仍可表態。議題和文章回答目前不送出。',
    more: <p>揭曉前會遮蔽可辨識的來源，文章內容或用詞仍可能留下線索。進入下一題或離開頁面會清除本地選擇。</p>,
  },
  {
    id: 'contact', title: '更正、聯絡與移除請求',
    text: '媒體名稱、識別圖或收錄範圍需要修正時，請提供媒體名稱、頁面位置和公開可查的來源。GitHub 問題區是公開的，請勿貼上帳密、個人回答或私人聯絡資料。',
    more: <p><a href="https://github.com/skyhong2002/lean/issues/new" target="_blank" rel="noopener noreferrer">到 GitHub 提出問題或移除請求 ↗</a></p>,
  },
] as const

type SectionId = typeof sections[number]['id']
const notes: Record<Page, SectionId[]> = {
  public:['community','ballot','privacy'], studio:['preferences','share'], insights:['media'],topics:['topics'],
  home: ['about','media','community'], contribute: ['ballot','media','community'], ballot: ['ballot','media'], results: ['results','community','account'],
  share: ['share','results'], study: ['about'], login: ['account','privacy'],
  history: ['account','privacy'], settings: ['privacy','account'],
}
const offline = location.protocol === 'file:'
const root = import.meta.env.BASE_URL
const path = root + 'method/'
const prefix = offline ? '#guide-' : path + '#'
const guideUrl = (id?: SectionId) => id ? prefix + id : offline ? '#guide' : path
const readingGuide = () => offline ? /^#guide($|-)/.test(location.hash) : location.pathname === path

// The app stays mounted behind the guide. A trip to the explanation must not
// reset a draft, the share selection or a research exercise.
export function useGuide(returnHash: string) {
  const [visible,setVisible] = useState(readingGuide)
  useEffect(() => {
    const change = () => setVisible(readingGuide())
    window.addEventListener('popstate', change)
    window.addEventListener('hashchange', change)
    return () => {
      window.removeEventListener('popstate', change)
      window.removeEventListener('hashchange', change)
    }
  },[])
  useLayoutEffect(() => {
    document.title = visible ? '資料來源與計算方式｜Lean' : 'Lean｜我眼中的媒體'
    if (visible) {
      const target = document.getElementById(location.hash.slice(1)) ?? document.getElementById('guide')
      target?.focus({preventScroll:true})
      if (target?.id === 'guide') window.scrollTo(0,0)
      else target?.scrollIntoView()
    }
  },[visible])
  function show(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    if (visible) return
    event.preventDefault()
    history.pushState(null,'',event.currentTarget.href)
    setVisible(true)
  }
  function close() {
    if (!visible) return
    history.replaceState(null,'',offline ? location.href.split('#')[0] : root + returnHash)
    setVisible(false)
    window.scrollTo(0,0)
    document.querySelector<HTMLElement>('.site-brand')?.focus({preventScroll:true})
  }
  return {visible, show, close}
}
export type Guide = ReturnType<typeof useGuide>

export function GuideLink({id,guide,children}: { id?: SectionId; guide: Guide; children: ReactNode }) {
  return <a href={guideUrl(id)} onClick={guide.visible && !id ? event => {
    event.preventDefault()
    document.getElementById('guide')?.focus({preventScroll:true})
    window.scrollTo(0,0)
    history.replaceState(null,'',guideUrl())
  } : guide.show}>{children}</a>
}

export function FooterMethod({page,guide}: {page: Page; guide: Guide}) {
  useLayoutEffect(() => {
    if (location.hash === '#method') {
      const target = document.getElementById('method')
      target?.closest('details')?.setAttribute('open','')
      target?.scrollIntoView()
    }
  },[])
  return <details className="footer-notes">
    <summary><span>本頁的資料來源與計算方式 <Info size={14} aria-hidden="true" /></span>
      <ChevronDown size={17} aria-hidden="true" /></summary>
    <div id="method">
      {notes[page].map(id => {
        const item = sections.find(s => s.id === id)!
        return <section key={id}><h2>{item.title}</h2><p>{item.text}</p></section>
      })}
      <GuideLink guide={guide} id={notes[page][0]}>完整的資料來源與計算方式 →</GuideLink>
    </div>
  </details>
}

export function MethodPage({guide,page}: {guide: Guide; page: Page}) {
  const [active,setActive] = useState<string>('')
  useEffect(() => {
    const items = sections.map(s => document.getElementById(guideUrl(s.id).split('#')[1])!)
    let frame = 0
    function update() {
      frame = 0
      const current = items.filter(h => h.getBoundingClientRect().top < 125).at(-1)
      setActive(current?.id ?? '')
    }
    function onScroll() { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll',onScroll,{passive:true})
    window.addEventListener('resize',onScroll)
    return () => {
      window.removeEventListener('scroll',onScroll)
      window.removeEventListener('resize',onScroll)
      cancelAnimationFrame(frame)
    }
  },[])
  return <main className="guide-page">
    <div className="guide-heading">
      <button type="button" onClick={guide.close}><ArrowLeft size={15}/>{page === 'home' ? '回首頁' : '返回原頁'}</button>
      <h1 id="guide" tabIndex={-1}>資料來源與計算方式</h1>
    </div>
    <nav aria-label="本頁大綱">
      <h2>本頁大綱</h2>
      <ol>{sections.map(s => {
        const id = guideUrl(s.id).split('#')[1]
        return <li key={s.id}><a href={'#' + id} aria-current={active === id ? 'location' : undefined}>{s.title}</a></li>
      })}</ol>
    </nav>
    <article>{sections.map(s => <section key={s.id}>
      <h2 tabIndex={-1} id={guideUrl(s.id).split('#')[1]}>{s.title}</h2>
      <p>{s.text}</p>{s.more}
    </section>)}</article>
  </main>
}
