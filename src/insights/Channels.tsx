import { useState } from 'react'
import { useMedia } from '../live'
import { observationPeriod } from '../model'
import { channelWindow } from './channelMetrics'
import { rankedChannels, youtubeUrl } from './rankedChannels'
import { People } from './People'

const source = 'https://youtube.observe.tw'

// The downloadable preview has eight brands and nine channel links, no ranking.
const offlineIds = new Set(['1346','76','2921','1635','531','187','274','404','1140'])
const offlineSites = Object.entries(rankedChannels).map(([domain,channels])=>({
  domain, channels:channels.filter(c=>offlineIds.has(c.id)),
}))

export function Channels({onMedia}: {onMedia?: (id:string)=>void}) {
  const {media,data,live} = useMedia()
  const sites = live ? data?.ranking?.sites.filter(site=>site.channels.length) ?? [] :
    media.flatMap(item=>{
      const host=new URL(item.url).hostname.replace(/^www\./,'')
      const site=offlineSites.find(s=>s.domain===host || 'news.'+s.domain===host)
      return site?.channels.length ? [{...site,name:item.name,tagId:item.id}] : []
    })
  const direct = live ? data?.ranking?.sites.flatMap(s=>s.directChannel ? [s.directChannel] : []) ?? [] : []
  const directLinks = direct.length ? <div>
    <h3>僅有 YouTube 連結</h3>
    <p>有影目錄暫查不到以下頻道，連結不套用日期篩選。</p>
    {direct.map(c=><p key={c.youtubeId}><a href={youtubeUrl(c)} target="_blank" rel="noreferrer">{c.title} ↗</a> {c.note}</p>)}
  </div> : null
  const [start, today] = observationPeriod().replaceAll('/', '-').split(' – ')
  const [selected, setChannelId] = useState('')
  const channelId = selected || sites[0]?.channels[0].id
  const site = sites.find(site=>site.channels.some(c=>c.id===channelId))
  const note = site?.channels.find(c=>c.id===channelId)?.note
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(today)
  const outlet = media.find(item => item.id === site?.tagId)
  const valid = !!site && channelWindow(from, to) && to <= today
  if (!sites.length) return directLinks ?? <p>目前沒有可查詢的本期頻道。<a href={source+'/channels'} target="_blank" rel="noreferrer">前往有影儀表板 ↗</a></p>
  return <section>
    <h2>YouTube 頻道與影片</h2>
    <p>選擇頻道和發布日期（台北時間），到有影儀表板查看收錄的影片與各片累計觀看次數。</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <label>頻道<br />
        <select value={channelId} onChange={e => setChannelId(e.target.value)}>
          {!site && <option value={channelId}>此頻道已不在本期名單</option>}
          {sites.map(row=><optgroup key={row.domain} label={row.name}>
            {row.channels.map(({id,title})=><option key={id} value={id}>{title}</option>)}
          </optgroup>)}
        </select>
      </label>
      <label>開始日期<br /><input type="date" value={from} max={today} onChange={e => setFrom(e.target.value)} /></label>
      <label>結束日期<br /><input type="date" value={to} max={today} onChange={e => setTo(e.target.value)} /></label>
    </div>
    {note && <p>{note}</p>}
    {outlet && onMedia && <p>
      <button type="button" className="btn" onClick={()=>onMedia(outlet.id)}>標註{outlet.name}</button>
      作答範圍為整個品牌。
    </p>}
    {site && (valid ? <p>
      <a className="btn" target="_blank" rel="noreferrer"
        href={source + '/videos?' + new URLSearchParams({ channelId, from, to })}>查看期間影片 ↗</a>
      <a className="btn" target="_blank" rel="noreferrer" href={source + '/channels/' + channelId}>查看頻道統計 ↗</a>
    </p> : <p role="status">請填入完整日期，起日不能晚於迄日，最晚可選今天。</p>)}
    <p>頻道統計不受上方日期限制，另列累計觀看和近七日、近月增量，包含舊片。觀看次數無法換算成觀眾人數。</p>
    <p>同品牌各頻道分開看。來源只收錄部分影片，缺值不算零。<a target="_blank" rel="noreferrer"
      href={source + '/about#channels'}>有影儀表板的計算方式 ↗</a></p>
    {directLinks}
    {valid && <People channelId={channelId} from={from} to={to} />}
  </section>
}
