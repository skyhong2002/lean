import { DirectoryStatus, useMedia } from '../live'

// 與目錄的官方網址逐一核對。保留新聞子網域，避免連到整個集團的報表。
const reports = new Map([
  ['cna', 'cna.com.tw'], ['pts', 'news.pts.org.tw'],
  ['udn', 'udn.com'], ['setn', 'setn.com'],
  ['rti', 'rti.org.tw'], ['ltn', 'news.ltn.com.tw'],
  ['cts', 'news.cts.com.tw'], ['tvbs', 'news.tvbs.com.tw'],
])
const external = { target: '_blank', rel: 'noopener noreferrer' }

export function Traffic() {
  const { media } = useMedia()
  return (
    <section>
      <h2>查詢網站月造訪估算</h2>
      <p>同一人一個月可以造訪多次，一次也可以看好幾篇。整站造訪量無法換算成單篇閱讀次數、不重複讀者或支持程度。Lean 不依流量替回答加權。</p>
      <p>點選網域，在新分頁查看網站雷達的月報。比較時請對照同一月份。缺估不算零，新聞子網域缺估時也不以主網域補值。</p>
      {!media.length ? <DirectoryStatus /> : <ul className="guide-media">
        {media.map(({ id, name, url }) => {
          const domain = reports.get(id)
          if (!domain || new URL(url).hostname.replace(/^www\./, '') !== domain) {
            return <li key={id}>{name}　尚無核對過的報表</li>
          }
          return <li key={id}>
            <div>
              {name}　<a href={`https://site.observe.tw/site/${domain}/`} {...external}>{domain}</a>
              {domain.startsWith('news.') && <small>（新聞子網域）</small>}
              {id === 'udn' && <p>聯合新聞網是跨品牌入口，整站也包含其他來源的內容，無法拆算聯合報的流量。</p>}
            </div>
          </li>
        })}
      </ul>}
      <p>資料來源：<a href="https://site.observe.tw/api/#method" {...external}>網站雷達 site.observe.tw（Similarweb 估算）</a>。月報的 k、m、b 分別代表千、百萬、十億次。Lean 僅提供連結。</p>
    </section>
  )
}
