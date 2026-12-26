import { useState } from 'react'
import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'

// 與目錄的官方網址逐一核對。保留新聞子網域，避免連到整個集團的報表。
const reports = new Map([
  ['cna', 'cna.com.tw'], ['pts', 'news.pts.org.tw'], ['udn', 'udn.com'],
  ['setn', 'setn.com'], ['rti', 'rti.org.tw'], ['ltn', 'news.ltn.com.tw'],
  ['cts', 'news.cts.com.tw'], ['tvbs', 'news.tvbs.com.tw'], ['ftv', 'ftvnews.com.tw'],
  ['chinatimes', 'chinatimes.com'], ['ettoday', 'ettoday.net'], ['udnmoney', 'money.udn.com'],
  ['nownews', 'nownews.com'], ['ctitv', 'ctinews.com'], ['ftnn', 'ftnn.com.tw'],
  ['storm', 'storm.mg'], ['nextapple', 'news.nextapple.com'], ['ebc', 'news.ebc.net.tw'],
  ['mirrordaily', 'mirrordaily.news'], ['taisounds', 'taisounds.com'], ['cdns', 'cdns.com.tw'],
  ['newtalk', 'newtalk.tw'], ['mirror', 'mirrormedia.mg'], ['ctwant', 'ctwant.com'],
  ['knews', 'knews.com.tw'], ['mnews', 'mnews.tw'], ['taipeitimes', 'taipeitimes.com'],
  ['ttv', 'news.ttv.com.tw'], ['upmedia', 'upmedia.mg'], ['ksnews', 'ksnews.com.tw'],
  ['ydn', 'ydn.com.tw'], ['cnyes', 'news.cnyes.com'], ['i_meihua', 'i-meihua.com'],
  ['nexttv', 'nexttv.com.tw'], ['tyenews', 'tyenews.com'], ['eracom', 'eracom.com.tw'],
  ['daai', 'daai.tv'], ['people', 'peoplenews.tw'], ['cnews', 'cnews.com.tw'],
  ['businesstoday', 'businesstoday.com.tw'], ['tnl', 'thenewslens.com'], ['taro', 'taronews.tw'],
  ['matsu_news', 'matsu-news.gov.tw'], ['cmmedia', 'cmmedia.com.tw'], ['bccnews', 'bccnews.com.tw'],
  ['gvm', 'gvm.com.tw'], ['hakkatv', 'hakkatv.org.tw'], ['taiwanplus', 'taiwanplus.com'],
  ['reporter', 'twreporter.org'], ['fountmedia', 'fountmedia.io'], ['anntw', 'anntw.com'],
  ['civilmedia', 'civilmedia.tw'], ['einfo', 'e-info.org.tw'], ['newsmarket', 'newsmarket.com.tw'],
  ['coolloud', 'coolloud.org.tw'], ['musou', 'watchout.tw'],
])
const external = { target: '_blank', rel: 'noopener noreferrer' }

export function Traffic({onMedia}: {onMedia?: (id:string)=>void}) {
  const { media } = useMedia()
  const [query,setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const rows = media.filter(({id,name,aliases})=>
    [name,id,reports.get(id) ?? '',...aliases].some(item=>item.toLowerCase().includes(term)))
  return (
    <section>
      <h2>網站月造訪估算</h2>
      <dl className="insights-metrics">
        <div><dt>每月造訪次數</dt><dd>尚未匯入</dd></div>
        <div><dt>較上月增減</dt><dd>尚未匯入</dd></div>
      </dl>
      <p>點選網域，到網站雷達查閱月報。請選相同月份比較。新聞子網域缺估時，不以主網域補值。</p>
      {!media.length ? <DirectoryStatus /> : <>
        <div className="insights-controls">
          <input type="search" aria-label="搜尋媒體或網域" placeholder="搜尋媒體或網域" value={query} onChange={e=>setQuery(e.target.value)}/>
        </div>
        {!rows.length && <p role="status">沒有符合的媒體，請換個關鍵字。</p>}
        <ul className="insights-report">
          {rows.map(item => {
            const { id, name, url } = item
            const domain = reports.get(id)
            const verified = domain && new URL(url).hostname.replace(/^www\./, '') === domain
            return <li key={id}>
              <MediaMark media={item}/>
              <div>
                <strong>{name}</strong>
                {verified ? <a href={`https://site.observe.tw/site/${domain}/`} {...external}>{domain} ↗</a>
                  : <p>尚無核對過的報表</p>}
              </div>
              {onMedia && <button type="button" className="btn" aria-label={'標註'+name} onClick={()=>onMedia(id)}>標註</button>}
            </li>
          })}
        </ul>
      </>}
      <p>同一人可多次造訪。整站估算涵蓋不同類型的內容，例如聯合新聞網也收錄其他來源，無法拆算聯合報的流量。</p>
      <p>資料來源為<a href="https://site.observe.tw/api/#method" {...external}>網站雷達 site.observe.tw（Similarweb 估算）</a>。月報的 k、m、b 分別代表千、百萬、十億次。</p>
    </section>
  )
}
