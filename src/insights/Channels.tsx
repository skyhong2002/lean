import { useState } from 'react'
import { useMedia } from '../live'
import { observationPeriod } from '../model'
import { channelWindow } from './channelMetrics'
import { People } from './People'

// 有影儀表板站內連結，2026-12-27 逐頁核對。編號只供導航。
const channels = [
  ['1346', '中央社'], ['76', '公視新聞網'], ['2921', '聯合報 UDN'],
  ['1635', '三立新聞網SETN'], ['531', 'Rti中央廣播電臺'], ['187', '自由時報電子報'],
  ['274', '華視新聞 CH52'], ['404', 'TVBS NEWS'], ['1140', 'TVBS新聞網'],
]
const source = 'https://youtube.observe.tw'

const brandIds = new Map([
  ['1346','cna'], ['76','pts'], ['2921','udn'], ['1635','setn'], ['531','rti'],
  ['187','ltn'], ['274','cts'], ['404','tvbs'], ['1140','tvbs'],
])

export function Channels({onMedia}: {onMedia?: (id:string)=>void}) {
  const {media} = useMedia()
  const [start, today] = observationPeriod().replaceAll('/', '-').split(' – ')
  const [channelId, setChannelId] = useState(channels[0][0])
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(today)
  const outlet = media.find(item => item.id === brandIds.get(channelId))
  const valid = channelWindow(from, to) && to <= today
  return <section>
    <h2>YouTube 頻道與影片</h2>
    <p>選擇頻道和發布日期（台北時間），到有影儀表板查看收錄的影片與各片累計觀看次數。</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <label>頻道<br />
        <select value={channelId} onChange={e => setChannelId(e.target.value)}>
          {channels.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label>開始日期<br /><input type="date" value={from} max={today} onChange={e => setFrom(e.target.value)} /></label>
      <label>結束日期<br /><input type="date" value={to} max={today} onChange={e => setTo(e.target.value)} /></label>
    </div>
    {valid && <dl className="insights-metrics">
      <div><dt>期間發布影片</dt><dd>尚未匯入</dd></div>
      <div><dt>影片累計觀看次數</dt><dd>尚未匯入</dd></div>
      <div><dt>頻道觀看增量</dt><dd>尚未匯入</dd></div>
    </dl>}
    {outlet && onMedia && <p>
      <button type="button" className="btn" onClick={()=>onMedia(outlet.id)}>標註{outlet.name}</button>
      作答範圍為整個品牌。
    </p>}
    {valid ? <p>
      <a className="btn" target="_blank" rel="noreferrer"
        href={source + '/videos?' + new URLSearchParams({ channelId, from, to })}>查看期間影片 ↗</a>
      <a className="btn" target="_blank" rel="noreferrer" href={source + '/channels/' + channelId}>查看頻道統計 ↗</a>
    </p> : <p role="status">請填入完整日期，起日不能晚於迄日，最晚可選今天。</p>}
    <p>頻道統計不受上方日期限制，另列累計觀看和近七日、近月增量，包含舊片。觀看次數無法換算成觀眾人數。</p>
    <p>同品牌各頻道分開看。來源只收錄部分影片，缺值不算零。<a target="_blank" rel="noreferrer"
      href={source + '/about#channels'}>有影儀表板的計算方式 ↗</a></p>
    {valid && <People channelId={channelId} from={from} to={to} />}
  </section>
}
