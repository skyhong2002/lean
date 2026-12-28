import { useState } from 'react'
import { FileJson, Search } from 'lucide-react'
import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'
import { youtubeUrl } from './rankedChannels'
import './traffic.css'

// 與目錄的官方網址逐一核對。保留新聞子網域，避免連到整個集團的報表。
const reports = new Map([
  ['cna', 'cna.com.tw'], ['pts', 'news.pts.org.tw'], ['udn', 'udn.com'],
  ['setn', 'setn.com'], ['rti', 'rti.org.tw'], ['ltn', 'news.ltn.com.tw'],
  ['cts', 'news.cts.com.tw'], ['tvbs', 'news.tvbs.com.tw'],
])
const external = { target: '_blank', rel: 'noopener noreferrer' }
const stamp = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', dateStyle:'short', timeStyle:'short', hourCycle:'h23',
})
const normalize = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g,'').replaceAll('臺','台')

function ChannelMark({ id, title }: { id: string; title: string }) {
  const [failed, setFailed] = useState(false)
  return <span className="media-mark" aria-hidden="true" data-short={Array.from(title).slice(0,2).join('')}>
    {!failed && <img src={`/media/channels/${encodeURIComponent(id)}.png`} loading="lazy" alt=""
      width={24} height={24} onError={()=>setFailed(true)} />}
  </span>
}

export function Traffic({onMedia, initialQuery = ''}: {onMedia?: (id:string)=>void; initialQuery?: string}) {
  const { media, data } = useMedia()
  const [query,setQuery] = useState(initialQuery)
  const ranking = data?.ranking
  if (data && ranking) {
    const { sites, month, fetchedAt } = ranking
    const outlets = new Map(media.map(item=>[item.id,item]))
    const volumes = new Map(data.media.map(item=>[item.id,item.last24h]))
    const channels = new Set(sites.flatMap(site=>site.channels.map(channel=>channel.id)))
    const term = normalize(query)
    const results = sites.filter(({domain,name,tagId,channels,directChannel})=>{
      const item = tagId && outlets.get(tagId)
      return !term || [domain,name,tagId ?? '',...(item ? [item.name,...item.aliases] : []),
        directChannel?.title ?? '', ...channels.map(channel=>channel.title)].some(value=>normalize(value).includes(term))
    })
    return <section className="source-comparison">
      <h2>{month.slice(0,4)} 年 {Number(month.slice(4))} 月新聞網站前 {sites.length} 名</h2>
      <p className="insights-stamp">網站雷達「新聞」排行，排除「非台灣」，依網域的台灣月造訪估算排序。</p>
      <dl className="insights-metrics">
        <div><dt>對應新文易數</dt><dd>{sites.filter(site=>site.tagId).length} 站</dd></div>
        <div><dt>對應有影</dt><dd>{sites.filter(site=>site.channels.length).length} 站</dd></div>
        <div><dt>有影頻道</dt><dd>{channels.size} 個</dd></div>
      </dl>
      <div className="insights-controls">
        <label className="insights-search">
          <Search size={16} aria-hidden="true"/>
          <input type="search" aria-label="搜尋媒體、網域或頻道" placeholder="搜尋媒體、網域或頻道" value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>
        <a className="btn" href="/api/media" {...external}><FileJson size={16} aria-hidden="true"/>來源清單 JSON</a>
      </div>
      <p className="insights-count" role="status">{results.length
        ? `顯示 ${results.length} / ${sites.length} 站 · 點網域、媒體或頻道查看原始資料`
        : '沒有符合的來源，請換個關鍵字。'}</p>
      {!!results.length && <table className="source-table" aria-label="網站雷達、新文易數與有影來源對照">
        <thead><tr>
          <th scope="col">網站雷達</th><th scope="col">台灣月造訪<small>百萬次</small></th>
          <th scope="col">新文易數<small>近 24 小時</small></th><th scope="col">影音來源</th>
          {onMedia && <th scope="col">貢獻</th>}
        </tr></thead>
        <tbody>{results.map(({rank,domain,name,taiwanVisits,taiwanBasis,tagId,channels,directChannel})=>{
          const item = tagId ? outlets.get(tagId) : undefined
          const volume = tagId ? volumes.get(tagId) : null
          return <tr key={domain}>
            <th scope="row">
              <span className="source-name"><span className="source-rank">{rank}</span>{item && <MediaMark media={item}/>}{name}</span>
              <a href={`https://site.observe.tw/site/${domain}/`} {...external}>{domain}</a>
            </th>
            <td className="source-visits"><span>台灣月造訪</span>
              {taiwanVisits == null ? '—' : <>{taiwanBasis==='bound' && '上限 '}{taiwanVisits}<span> 百萬次</span></>}
            </td>
            <td className="source-articles"><span>新文易數</span>
              {tagId ? <div>
                <a href={`https://tag.observe.tw/media/${encodeURIComponent(tagId)}/?hours=24`} {...external}>
                  {item && <MediaMark media={item}/>}{item?.name ?? tagId}
                </a>
                <small><span>近 24 小時 </span>{volume == null ? '篇數暫缺' : volume.toLocaleString('zh-TW')+' 篇'}</small>
              </div> : <small>尚未核對</small>}
            </td>
            <td className="source-channels"><span>影音來源</span>
              <div>{channels.map(channel=>
                <div key={channel.id}>
                  <a href={`https://youtube.observe.tw/channels/${channel.id}`} {...external}>
                    <ChannelMark id={channel.id} title={channel.title}/>{channel.title}
                  </a>
                  {channel.note && <small>{channel.note}</small>}
                </div>
              )}
              {directChannel && <>
                <a href={youtubeUrl(directChannel)} {...external}>{directChannel.title} · YouTube ↗</a>
                <small>{directChannel.note} 有影目錄暫查不到此頻道。</small>
              </>}
              {!channels.length && !directChannel && <small>尚無已核對頻道</small>}</div>
            </td>
            {onMedia && <td className="source-action">{item
              ? <button type="button" className="btn" aria-label={'標註'+item.name} onClick={()=>onMedia(item.id)}>標註</button>
              : <small>暫停標註</small>}</td>}
          </tr>
        })}</tbody>
      </table>}
      <p className="insights-note">資料來源為<a href="https://site.observe.tw/api/#method" {...external}>網站雷達 site.observe.tw（Similarweb 估算）</a>。排行取自 <time dateTime={fetchedAt}>{stamp.format(new Date(fetchedAt))}</time>，新文易數更新於 <time dateTime={data.generatedAt}>{stamp.format(new Date(data.generatedAt))}</time>（台北）。</p>
      <p className="insights-note">資料來源為<a href="https://youtube.observe.tw/api/" {...external}>有影儀表板 youtube.observe.tw</a>，核對日期為 {ranking.channelsCheckedOn}。部分頻道只有歷史影片。整個網域可含多種內容，同一人也可重複造訪。清單供人工核對與後續 AI 選材，內容仍需確認授權。頻道缺漏不代表沒有影片，流量與篇數都不能用來判定立場。</p>
    </section>
  }
  if (!media.length) return <DirectoryStatus />
  const term = query.trim().toLowerCase()
  const rows = media.filter(({id,name,aliases})=>
    [name,id,reports.get(id) ?? '',...aliases].some(item=>item.toLowerCase().includes(term)))
  return (
    <section>
      <h2>網站月造訪估算</h2>
      <p>點選網域，到網站雷達查閱月報。請選相同月份比較。新聞子網域缺估時，不以主網域補值。</p>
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
      <p>同一人可多次造訪。整站估算涵蓋不同類型的內容，例如聯合新聞網也收錄其他來源，無法拆算聯合報的流量。</p>
      <p>資料來源為<a href="https://site.observe.tw/api/#method" {...external}>網站雷達 site.observe.tw（Similarweb 估算）</a>。月報的 k、m、b 分別代表千、百萬、十億次。</p>
    </section>
  )
}
