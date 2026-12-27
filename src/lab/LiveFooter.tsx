// Adapted from tag.observe.tw's SiteFooter, FooterMethod and PageOutline (MIT, Sky Hong).
import { useEffect, useLayoutEffect, useState } from 'react'
import { ArrowUp, ArrowUpRight, ChevronDown, CodeXml, Info, MessageSquareText } from 'lucide-react'
import { Wordmark } from '../art/Art'
import { InstallApp } from '../InstallApp'
import { useMedia } from '../live'
import { OPTIONS } from '../model'
import '../site-footer.css'

const project = 'https://github.com/skyhong2002/lean'
const external = { target: '_blank', rel: 'noopener noreferrer' }
const time = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

// Keep the per-page notes and the full guide in sync. The earlier ballot
// has its own consent policy and its own guide at /previous/method/.
const sections = {
  about: {
    title: '關於 Lean',
    text: 'Lean 是 Come Out 的媒體認知專案。請回想近 28 天接觸的台灣政治新聞，描述各家報導常呈現哪些觀點。不同讀者可能有不同印象，觀察也會隨時間改變。',
    more: <p>日期按台灣時間計算，含今天。前四個方向可以複選，其餘選項單選。Lean 不會用你的回答推測個人政治立場。</p>,
  },
  readers: {
    title: '讀者觀察',
    text: '按下「送出並更新統計」才會公開計入這家媒體的分布。每個選項的百分比等於勾選該項的份數除以這家媒體的回覆總數，含略過。可以複選，所以總和可能超過 100%。',
    more: <>
      <p>同一瀏覽器對同一家媒體只計最後一次送出的回覆。第一份就會計入，人數少時別人可能從變化推測你的選項。這些自願回覆無法代表全體讀者。</p>
      <dl>{OPTIONS.map(option => <div key={option.id}><dt>{option.label}</dt><dd>{option.description}</dd></div>)}</dl>
    </>,
  },
  friends: {
    title: '朋友對照',
    text: '選 2 到 5 家媒體，邀請連結只帶名單。你和朋友各自選好，再用文字卡交換勾選的答案。分享不會自動送出統計。',
    more: <p>對照時會標示選項相同、部分重疊或不同。任一方未分享、略過、接觸不足或有接觸但難判斷，該家就不比較。保留兩則完整訊息，日後可以用「找回對照」重看。</p>,
  },
  map: {
    title: '媒體地圖',
    text: '圓面積依新文易數近 24 小時收錄的文章篇數縮放。缺少篇數的媒體不列入排名。篇數無法換算成讀者人數，也不能用來判斷立場。',
    more: <p>篇數相同時並列。頁尾數字涵蓋新文易數全站，範圍比地圖上的本期名單更廣。</p>,
  },
  news: {
    title: '即時新聞與同題報導',
    text: '新文易數提供近期收錄的新聞標題和同題報導。點標題可到原站閱讀，展開事件可比較各家用詞。事件篇數按近 24 小時的刊出時間統計，小圖則顯示近 12 小時的逐時收錄量。',
    more: <p>小圖由左到右，愈右愈新，各事件獨立縮放。新聞來源可包含本期名單以外的媒體。讀者觀察以整家媒體為單位，不對單篇文章評分。</p>,
  },
  sources: {
    title: '來源對照',
    text: '網站雷達「新聞」排行排除「非台灣」標籤，按台灣月造訪估算選前 30 個網域。Lean 逐站核對新文易數的出版媒體及有影的新聞頻道，同一品牌只答一次。流量不影響回覆權重。',
    more: <p>
      每小時查詢<a href="https://site.observe.tw/api/" {...external}>網站雷達</a>的月排行。開啟、切回頁面及在前景時每分鐘查詢
      <a href="https://tag.observe.tw/api/v1/media-stats" {...external}>新文易數</a>，超過五分鐘的統計暫停顯示。
      <a href="https://youtube.observe.tw/api/" {...external}>有影</a>的頻道歸屬由人工核對。未核對到頻道時，仍可依報導作答。
    </p>,
  },
  privacy: {
    title: '隱私與撤回',
    text: '即時回覆只存於伺服器記憶體，自最後送出起最多保留 28 天，服務重啟即清除。用原瀏覽器在「讀者觀察」展開「撤回先前的觀察」，即使媒體已下榜也能撤回。清除網站資料會失去撤回憑證。',
    more: <>
      <p>朋友對照和讀者觀察共用本頁選項。勾選暫存後，名單和選項才會寫入分頁的工作階段儲存空間，跨日後清除。撤回無法收回已分享的副本。</p>
      <p>即時版不用登入，與<a href="/previous/#/contribute" {...external}>舊版帳號與撤回紀錄</a>分開。舊版已停止收件，過去的回答不會加入即時統計。可在原瀏覽器的舊版總覽撤回舊回答。</p>
    </>,
  },
}

type Section = keyof typeof sections
const notes: Record<number, Section[]> = {
  0: ['friends', 'privacy'], 1: ['readers', 'privacy'], 2: ['map', 'sources'], 3: ['sources'], 5: ['news'],
}
const ids = Object.keys(sections) as Section[]

export function LiveGuide() {
  const [active, setActive] = useState<Section>()
  useLayoutEffect(() => {
    const target = document.getElementById(location.hash.slice(1))
    target?.focus({ preventScroll: true })
    target?.scrollIntoView()
  }, [])
  useEffect(() => {
    const headings = ids.map(id => document.getElementById('guide-' + id)!)
    function update() {
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const index = atEnd ? ids.length : headings.filter(h => h.getBoundingClientRect().top <= 120).length
      setActive(ids[index - 1])
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return <div className="guide-page">
    <h1 id="guide" tabIndex={-1}>資料來源與計算方式</h1>
    <nav aria-label="本頁大綱">
      <h2>本頁大綱</h2>
      <ol>{ids.map(id => <li key={id}>
        <a href={'#guide-' + id} aria-current={active === id ? 'location' : undefined}>{sections[id].title}</a>
      </li>)}</ol>
    </nav>
    <article>{ids.map(id => <section key={id} aria-labelledby={'guide-' + id}>
      <h2 tabIndex={-1} id={'guide-' + id}>{sections[id].title}</h2>
      <p>{sections[id].text}</p>
      {sections[id].more}
    </section>)}</article>
  </div>
}

function backToTop() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  document.querySelector<HTMLElement>('.site-brand')?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export function LiveFooter({ tab, onHome }: { tab: number; onHome: () => void }) {
  const { data, error } = useMedia()
  const pages = notes[tab]
  return <footer className="site-footer">
    {pages && <details key={tab} className="footer-notes">
      <summary>
        <span>本頁的資料來源與計算方式 <Info size={14} aria-hidden="true" /></span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div id="method">
        {pages.map(id => <section key={id}>
          <h2>{sections[id].title}</h2>
          <p>{sections[id].text}</p>
        </section>)}
        <a href={'#guide-' + pages[0]}>完整的資料來源與計算方式 →</a>
      </div>
    </details>}
    <div className="footer-band">
      <div className="footer-wrap">
        <div className="footer-main">
          <div className="footer-brand">
            <a href="#readers" aria-label="回到 Lean 首頁" onClick={() => { onHome(); backToTop() }}><Wordmark /></a>
            <p><strong>同一家媒體，你看見哪些觀點？</strong></p>
            <p>整理自己的閱讀經驗，看看其他讀者怎麼看台灣媒體。</p>
            <div className="source-stats">
              {data ? <>
                <p>新文易數全站近 24 小時收錄 <strong>{data.last24h.toLocaleString('zh-TW')}</strong> 篇 · <strong>{data.publishingMedia24h.toLocaleString('zh-TW')}</strong> 家媒體發稿</p>
                <p>資料時間 <time dateTime={data.generatedAt}>{time.format(new Date(data.generatedAt))}</time>（台北）</p>
              </> : <span>{error ? '收錄統計暫時無法更新' : '讀取收錄統計中…'}</span>}
            </div>
            <div className="footer-tools">
              <a href={project} {...external}><CodeXml size={15} />GitHub</a>
              <a href={project + '/issues'} {...external}><MessageSquareText size={15} />問題回報</a>
              <InstallApp />
            </div>
          </div>
          <div className="footer-columns">
            <nav aria-label="資料與透明度">
              <h2>資料與透明度</h2>
              <a href="#guide-about">關於 Lean</a>
              <a href="#guide">資料來源與計算方式</a>
              <a href="#guide-privacy">隱私與撤回</a>
              <a href="/previous/#/contribute" {...external}>舊版帳號與撤回紀錄 <ArrowUpRight size={13} /></a>
            </nav>
            <nav aria-label="開發與聯絡">
              <h2>開發與聯絡</h2>
              <a href="/api/media" {...external}>媒體資料 JSON <ArrowUpRight size={13} /></a>
              <a href={project + '/milestones'} {...external}>開發進度 <ArrowUpRight size={13} /></a>
              <a href={project + '/issues/new'} {...external}>聯絡與移除請求 <ArrowUpRight size={13} /></a>
              <a href="https://observe.tw/" {...external}>更多觀察計畫 <ArrowUpRight size={13} /></a>
            </nav>
          </div>
        </div>
        <div className="footer-rights">
          <p>© 2026 Sky Hong · Lean 以 <a href={project + '/blob/main/LICENSE'} {...external}>MIT 授權</a> 開源 · 新聞內容與媒體識別圖權利歸各權利人所有</p>
          <button type="button" onClick={backToTop}>回到頂端 <ArrowUp size={13} /></button>
        </div>
      </div>
    </div>
  </footer>
}
