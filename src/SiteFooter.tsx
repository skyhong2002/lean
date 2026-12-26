import { ArrowUp, ArrowUpRight, CodeXml, MessageSquareText } from 'lucide-react'
import { Wordmark } from './art/Art'
import { FooterMethod, GuideLink, type Guide, type Page } from './Method'
import { InstallApp } from './InstallApp'
import { useMedia } from './live'
import './site-footer.css'

const timestamp = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
})
function SourceStats() {
  const {live,data,error} = useMedia()
  if (!live) return <p className="source-stats">本機版 · 未連接即時資料</p>
  if (!data) return <p className="source-stats">{error ? '新文易數資料暫時無法更新' : '讀取新文易數資料中…'}</p>
  return <div className="source-stats">
    <p>新文易數全站近 24 小時收錄 <strong>{data.last24h.toLocaleString('zh-TW')}</strong> 篇文章，來自 <strong>{data.publishingMedia24h.toLocaleString('zh-TW')}</strong> 家媒體</p>
    <p>資料時間 <time dateTime={data.generatedAt}>{timestamp.format(new Date(data.generatedAt))}</time>（台北）</p>
  </div>
}

const project = 'https://github.com/skyhong2002/lean'
const external = { target: '_blank', rel: 'noopener noreferrer' }

function backToTop() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.querySelector<HTMLElement>('.site-brand')?.focus({preventScroll:true})
  window.scrollTo({top:0,behavior:reduced ? 'auto' : 'smooth'})
}

// Adapted from tag.observe.tw SiteFooter / BackToTop (MIT, Sky Hong).
export function SiteFooter({page,guide,onHome}: {page:Page; guide:Guide; onHome:()=>void}) {
  return <footer className="site-footer">
    {!guide.visible && <FooterMethod key={page} page={page} guide={guide}/>}
    <div className="footer-band">
      <div className="footer-wrap">
        <div className="footer-main">
          <div className="footer-brand">
            <button type="button" onClick={() => {
              if (!guide.visible && page === 'home') backToTop()
              else onHome()
            }} aria-label="Lean 首頁"><Wordmark /></button>
            <p><strong>同一家媒體，你看見哪些觀點？</strong></p>
            <p>從自己的閱讀經驗出發，整理並分享你眼中的台灣媒體。</p>
            <SourceStats />
            <div className="footer-tools">
              <a href={project} {...external}><CodeXml size={16} />GitHub</a>
              <a href={project + '/issues'} {...external}><MessageSquareText size={15} />問題回報</a>
              {location.protocol !== 'file:' && <InstallApp />}
            </div>
          </div>
          <div className="footer-columns">
            <nav aria-label="資料與透明度">
              <h2>資料與透明度</h2>
              <GuideLink guide={guide} id="about">關於 Lean</GuideLink>
              <GuideLink guide={guide} id="media">媒體來源與收錄範圍</GuideLink>
              <GuideLink guide={guide}>資料來源與計算方式</GuideLink>
              <GuideLink guide={guide} id="privacy">隱私與資料刪除</GuideLink>
            </nav>
            <nav aria-label="開發與聯絡">
              <h2>開發與聯絡</h2>
              <a href={project + '/milestones'} {...external}>開發進度 <ArrowUpRight size={13}/></a>
              <GuideLink guide={guide} id="contact">聯絡與移除請求</GuideLink>
              <a href="https://tag.observe.tw/" {...external}>新文易數 <ArrowUpRight size={13}/></a>
              <a href="https://observe.tw/" {...external}>更多觀察計畫 <ArrowUpRight size={13}/></a>
            </nav>
          </div>
        </div>
        <div className="footer-rights">
          <p>© 2026 Sky Hong · Lean 採用 <a href={project + '/blob/main/LICENSE'} {...external}>MIT 授權</a> · 媒體識別圖權利歸各權利人所有</p>
          <button type="button" onClick={backToTop}>回到頂端 <ArrowUp size={14} /></button>
        </div>
      </div>
    </div>
  </footer>
}
