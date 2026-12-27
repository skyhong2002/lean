import { useState } from 'react'
import { ChartNoAxesColumn, ChevronLeft, ChevronRight } from 'lucide-react'
import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'
import { OPTIONS } from '../model'
import { reportMedia, type usePublic } from './usePublic'
import './home-results.css'

const directions = OPTIONS.slice(0,4)
const pageSize = 8

type Props = { onRound: (ids:string[]) => void; publication: ReturnType<typeof usePublic>; onMore: (id:string) => void }

export function HomeResults({publication,onMore,onRound}: Props) {
  const {media,data} = useMedia()
  const {reports,selected,state,failed,retry} = publication
  const [requested,setRequested] = useState(0)
  const volumes = new Map(data?.media.map(m=>[m.id,m.last24h]))
  const published = new Map(reports.filter(r=>r.total>0).map(r=>[r.id,r]))
  const ranking = data?.ranking
  const rows = (ranking || !media.length ? media : reportMedia(media,reports))
    .map(item=>({item,volume:volumes.get(item.id),report:published.get(item.id)}))
  if (!ranking) rows.sort((a,b)=>Number(!!b.report)-Number(!!a.report) || (b.volume ?? -1)-(a.volume ?? -1))
  const peak = Math.max(1,...rows.map(row=>row.volume ?? 0))
  const pages = Math.ceil(rows.length/pageSize)
  const page = Math.min(requested,Math.max(0,pages-1))
  const start = page*pageSize
  const visible = rows.slice(start,start+pageSize)
  const current = visible.filter(row => media.some(m => m.id === row.item.id)).map(row => row.item.id)
  const hasResults = visible.some(row=>row.report)
  return <section className="dash-card home-results" aria-label="讀者觀察分布">
    <div className="dash-top">
      <h2><ChartNoAxesColumn size={19} aria-hidden="true"/>讀者觀察分布</h2>
      <span role="status">{selected ? selected.period : state}
        {failed && <button type="button" className="dash-link" onClick={retry}>重試分布</button>}
      </span>
    </div>
    <p>{ranking ? <>網站雷達 {ranking.month.slice(0,4)} 年 {Number(ranking.month.slice(-2))} 月新聞前 30 名，依台灣月造訪估算排序。{media.length<30 && '僅顯示已核對的媒體。'}</> : hasResults && '已有分布的媒體優先顯示，各組按近 24 小時收錄篇數排列。'}「—」表示尚無資料。</p>
    {!!current.length && location.protocol !== 'file:' && <div className="round-summary">
      <strong>同一家媒體，大家看到的觀點一樣嗎？</strong>
      <button type="button" className="dash-link" onClick={()=>onRound(current)}>說說你對這 {current.length} 家的看法 →</button>
    </div>}
    {!media.length && <DirectoryStatus/>}
    {!!rows.length && <>
      <table aria-label="各媒體收錄篇數與讀者觀點占比">
        <thead><tr>
          <th scope="col">媒體</th><th scope="col">24 小時收錄</th><th scope="col">回覆數</th>
          {directions.map(o=><th scope="col" key={o.id}>{o.label}</th>)}
        </tr></thead>
        <tbody>{visible.map(({item,volume,report})=>{
          const site = ranking?.sites.find(s=>s.tagId===item.id)
          const name = <><MediaMark media={item}/><span>{item.name}</span></>
          return <tr className="home-result-row" key={item.id}>
            <th scope="row">{site && <small className="home-rank">{site.rank}</small>}{location.protocol==='file:' ? <span>{name}</span> :
              <button type="button" aria-label={'查看'+item.name+'的分布'} onClick={()=>onMore(item.id)}>{name}</button>}
            </th>
            <td>
              <small aria-hidden="true">24h 收錄</small>
              {volume==null ? '—' : <>{volume.toLocaleString('zh-TW')} 篇
                <span className="result-track" aria-hidden="true"><i style={{width:volume/peak*100+'%'}}/></span>
              </>}
            </td>
            <td><small aria-hidden="true">回覆數</small>{report ? report.total.toLocaleString('zh-TW')+' 份' : '—'}</td>
            {directions.map(({id,label})=>{
              const ratio = report && (report.counts[id]/report.total*100).toFixed(1)+'%'
              return <td key={id} data-choice={id}>
                <small aria-hidden="true">{label}</small>
                {ratio ?? '—'}
                <span className="result-track" aria-hidden="true">{ratio && <i style={{width:ratio}}/>}</span>
              </td>
            })}
          </tr>
        })}</tbody>
      </table>
      <div className="dash-pager">
        <span role="status">{start+1}–{start+visible.length} / {rows.length} 家</span>
        {pages>1 && <>
          <button type="button" aria-label="上一頁結果" disabled={page===0} onClick={()=>setRequested(page-1)}><ChevronLeft size={18}/></button>
          <button type="button" aria-label="下一頁結果" disabled={page+1>=pages} onClick={()=>setRequested(page+1)}><ChevronRight size={18}/></button>
        </>}
      </div>
    </>}
    {hasResults && <p>各方向占該家回覆數的比例，含略過。可複選，合計可能超過 100%。自願回覆不代表全民意見。</p>}
  </section>
}
