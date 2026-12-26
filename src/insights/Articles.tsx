import { useState } from 'react'
import { ArrowUpRight, PencilLine, Search } from 'lucide-react'
import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'

const external = { target: '_blank', rel: 'noopener noreferrer' }
const timeZone = 'Asia/Taipei'
const day = new Intl.DateTimeFormat('sv-SE', { timeZone })
const timestamp = new Intl.DateTimeFormat('zh-TW', {
  timeZone, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
})

export function Articles({onMedia}: {onMedia?: (id:string)=>void}) {
  const { media, data, live, expired } = useMedia()
  const [query,setQuery] = useState('')
  const [order,setOrder] = useState('high')
  const end = data && !expired ? Date.parse(data.generatedAt) : NaN
  const days = Number.isFinite(end) ? [day.format(end - 86_400_000), day.format(end)] : []
  const outlets = new Map(media?.map(item => [item.id,item]))
  const records = data?.media ?? []
  const max = Math.max(1, ...records.map(row => row.last24h ?? 0))
  const term = query.trim().toLowerCase()
  const rows = records.filter(({id,name}) =>
    [id, name, ...(outlets.get(id)?.aliases ?? [])].some(label => label.toLowerCase().includes(term))
  ).sort((a,b) => {
    if (order === 'name') return a.name.localeCompare(b.name, 'zh-Hant-TW')
    if (a.last24h == null || b.last24h == null) return Number(a.last24h == null) - Number(b.last24h == null)
    return order === 'high' ? b.last24h - a.last24h : a.last24h - b.last24h
  })
  return <section>
    <h2>各媒體近 24 小時收錄篇數</h2>
    {!live ? <p>本機版未連接即時資料。</p> :
      expired ? <p role="status">統計已過期，暫停顯示。</p> :
      !data ? <DirectoryStatus /> :
      <>
        <p className="insights-stamp">資料來自<a href="https://tag.observe.tw/api/v1/media-stats" {...external}>新文易數</a>　<time dateTime={data.generatedAt}>{timestamp.format(end)}</time>（台北）</p>
        <div className="insights-controls">
          <label className="insights-search">
            <Search size={17} aria-hidden="true"/>
            <input type="search" aria-label="搜尋媒體名稱或別名" placeholder="搜尋媒體名稱或別名" value={query} onChange={e=>setQuery(e.target.value)}/>
          </label>
          <select aria-label="媒體排序" value={order} onChange={e=>setOrder(e.target.value)}>
            <option value="high">篇數由多到少</option>
            <option value="low">篇數由少到多</option>
            <option value="name">按名稱排序</option>
          </select>
        </div>
        <p className="insights-count" role="status">{rows.length ? `顯示 ${rows.length} / ${records.length} 家 · 點名稱看原站文章` : '沒有符合的媒體，請換個關鍵字。'}</p>
        {rows.length > 0 && <div className="insights-bars" role="region" aria-label="收錄篇數對照" tabIndex={0}>
          {rows.map(({id,name,last24h}) => {
            const outlet = outlets.get(id)
            return <div className="insights-bar" key={id}>
              <dl>
                <dt>
                  {outlet && <MediaMark media={outlet}/>}
                  <a href={`https://tag.observe.tw/media/${encodeURIComponent(id)}/?hours=24`} {...external}>{name}</a>
                </dt>
                <dd>{last24h == null ? '缺資料' : `${last24h.toLocaleString('zh-TW')} 篇`}</dd>
              </dl>
              {last24h != null && <span className="insights-track" aria-hidden="true">
                <span style={{width:`${last24h/max*100}%`}}/>
              </span>}
              {outlet && onMedia && <button type="button" className="btn" onClick={()=>onMedia(id)} aria-label={'標註'+name}>
                <PencilLine size={14} aria-hidden="true"/>標註
              </button>}
            </div>
          })}
        </div>}
        <p className="insights-note">以本期名單中最高篇數為滿格。0 篇表示未收錄到報導，可能有延遲。缺資料不補零。</p>
      </>}
    <h3>同一件事，各家怎麼報？</h3>
    <div className="insights-links">
      {days.length ? days.map(date => (
        <a key={date} href={`https://tag.observe.tw/event/?day=${date}`} {...external}>{date} 事件表 <ArrowUpRight size={14}/></a>
      )) : <a href="https://tag.observe.tw/event/" {...external}>最新事件表 <ArrowUpRight size={14}/></a>}
      <a href="https://tag.observe.tw/topic/" {...external}>各家媒體議題表 <ArrowUpRight size={14}/></a>
    </div>
    <details>
      <summary>如何計算篇數與對照報導？</summary>
      <p>新文易數從統計時間回推 24 小時，依刊登時間計算，容許刊登時間超前統計時間 1 小時。排除待確認日期的文章、議題與專題入口頁。</p>
      <p>同一媒體的重複網址或同網址更新稿只計一篇。另開網址且分開收錄的更新稿各計一篇。聯播稿由不同媒體各自刊登、收錄時分別計數。篇數不代表事件數、原創量或閱讀量。</p>
      <p>事件表依台北日期分頁，範圍與近 24 小時不同。事件串依標籤分群，可能錯收或漏收。標題對照最多涵蓋 14 天，每天按台北時間取最多 400 篇，同一媒體相同標題只列一次。不能從報導相似度推斷政治立場。</p>
      <p>依<a href="https://tag.observe.tw/api/" {...external}>公開資料說明</a>，擷取內文的公開期限為刊登後 7 天。標題與原文連結另依來源保存。標題與內文著作權屬原媒體。</p>
    </details>
  </section>
}
