import { useState } from 'react'
import { ArrowRight, ChartNoAxesColumn, PenLine, UsersRound } from 'lucide-react'
import { MediaMark } from '../art/MediaMark'
import { ALL_MEDIA } from '../catalog'
import { DirectoryStatus, useMedia } from '../live'
import { QUESTION, type Media } from '../model'
import { ResponseBars } from './ResponseBars'
import { Sample } from './Sample'
import type { Report } from './types'
import { reportMedia, usePublic } from './usePublic'
import './community.css'
import './public-board.css'

type PickMedia = (id: string) => void
type Publication = ReturnType<typeof usePublic>
const date = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Taipei' })

function Status({ publication }: { publication: Publication }) {
  const { data, state, failed, retry } = publication
  return <div className="pub-status" role="status">
    {state && <strong>{state}</strong>}
    {failed && <button className="pub-link" type="button" onClick={retry}>重試分布</button>}
    {data && <span>{data.active ? '今日開放自願提交' : '目前未開放提交'}</span>}
  </div>
}

function choose(media: readonly Media[], reports: Report[], id: string) {
  return media.find(item => item.id === id) ??
    media.find(item => reports.some(report => item.id === report.id)) ?? media[0]
}

const method = '每項勾選份數除以該媒體回覆數，含略過。可複選，合計可能超過 100%。'

function Chart({ media, item, publication, label, compact, onPick, onMedia }: {
  media: readonly Media[]; item: Media; publication: Publication; label: string
  compact?: boolean; onPick: PickMedia; onMedia: PickMedia
}) {
  const report = publication.reports.find(r => r.id === item.id && r.total > 0)
  const available = useMedia().media.some(m => m.id === item.id)
  return <>
    <div className="pub-choice">
      <MediaMark media={item} />
      <select aria-label={label} value={item.id} onChange={event => onPick(event.target.value)}>
        {media.map(m => <option value={m.id} key={m.id}>
          {m.name}{publication.reports.some(r => r.id === m.id) ? ' · 已公開' : ''}
        </option>)}
      </select>
      {available ? <button className="pub-link" type="button" aria-label={'標註 ' + item.name + ' 的觀點'} onClick={() => onMedia(item.id)}>
        <PenLine size={15} aria-hidden="true" />標註
      </button> : <span>暫停標註</span>}
    </div>
    <div className="pub-count">
      <span>{compact ? '常見觀點' : '讀者選項'}</span>
      <span>{report ? '回覆 ' + report.total.toLocaleString('zh-TW') + ' 份' : '回覆數未公開'}</span>
    </div>
    <ResponseBars report={report} compact={compact}/>
    {report && !compact && <Sample report={report} />}
    {!report && !compact && <p className="pub-note">尚無可顯示的分布。破折號表示缺少公開資料。</p>}
  </>
}

export function Pulse({ onMedia, onMore }: { onMedia: PickMedia; onMore: PickMedia }) {
  const publication = usePublic()
  const { selected, reports } = publication
  const media = reportMedia(useMedia().media, reports)
  const [id, setId] = useState('')
  const item = choose(media, reports, id)
  return <section className="pub-card pub-pulse">
    <div className="pub-title">
      <h2><UsersRound size={19} aria-hidden="true" />讀者怎麼看</h2>
      <button type="button" className="pub-link" onClick={() => onMore(item?.id ?? '')}>
        完整分布 <ArrowRight size={15} aria-hidden="true" />
      </button>
    </div>
    <Status publication={publication} />
    {selected && <p className="pub-note">{selected.period} · 核准於 {date.format(new Date(selected.updatedAt))}（台灣）</p>}
    {item ? <Chart media={media} item={item} label="讀者觀察的媒體" compact
      publication={publication} onMedia={onMedia} onPick={setId}/> : <p className="pub-note">尚無可供選擇的媒體。</p>}
    <p className="pub-note">{selected ? method : '每家至少 20 份，再經隱私檢查與人工審核。破折號表示尚無公開資料。'}</p>
    <p className="pub-note">僅列四種方向。自願回覆不代表全民意見。</p>
  </section>
}

export function PublicBoard({ onMedia, onStart, first = '', setFirst }: {
  onMedia: PickMedia; onStart: () => void; first?: string; setFirst: PickMedia
}) {
  const { media: live, error } = useMedia()
  const [period, setPeriod] = useState('')
  const publication = usePublic(period)
  const { data, reports, selected } = publication
  const media = reportMedia(live, reports)
  const [second, setSecond] = useState('')
  // A historical result may arrive later than today's directory. Never
  // substitute an unrelated outlet for an explicit selection.
  const left = first ? media.find(item=>item.id===first) : choose(media,reports,'')
  const requestedName = ALL_MEDIA.find(item=>item.id===first)?.name ?? '這家媒體'
  const loading = (!live.length && !error) || (!data && !publication.failed)
  const others = media.filter(m => m.id !== left?.id)
  // Keep a selected historical outlet read-only while its report is missing.
  const historical = second && second !== left?.id && !others.some(item => item.id === second)
    ? ALL_MEDIA.find(item => item.id === second) : undefined
  if (historical) others.push(historical)
  const right = choose(others, reports, second)
  function switchPeriod(next: string) {
    // Keep the comparison pair in place if either report is absent in the other period.
    if (left) setFirst(left.id)
    if (right) setSecond(right.id)
    setPeriod(next)
  }
  return <main className="flow community pub-board">
    <div className="flow-heading">
      <div>
        <h1>群體分布</h1>
        <p>{QUESTION}</p>
      </div>
      <button type="button" className="btn btn-primary" disabled={!live.length} onClick={onStart}>
        <PenLine size={16} aria-hidden="true"/>加入我的觀察
      </button>
    </div>
    <div className="pub-title">
      <h2><ChartNoAxesColumn size={20} aria-hidden="true"/>同期媒體比較</h2>
      <Status publication={publication} />
    </div>
    <div className="pub-title pub-date">
      {selected ? <p>{selected.period} · 核准於 {date.format(new Date(selected.updatedAt))}（台灣）</p>
        : <p>核准後才顯示各家占比。可以先選擇媒體，標註你的觀察。</p>}
      {!!data?.windows.length && <label>切換觀察期
        <select value={period} onChange={event => switchPeriod(event.target.value)}>
          <option value="">最新公布</option>
          {period && !data.windows.some(w => w.period === period) && <option value={period} disabled>本期已下架</option>}
          {data.windows.map(w => <option key={w.period} value={w.period}>{w.period}</option>)}
        </select>
      </label>}
    </div>
    {!left && !first ? <DirectoryStatus /> : <div className="pub-columns">
      <section className="pub-card" aria-label="第一家分布">
        {left ? <Chart media={media} item={left} publication={publication} label="第一家媒體" onPick={id => { if (right?.id === id) setSecond(left.id); setFirst(id) }} onMedia={onMedia}/> : <>
          <p role="status">{loading ? '正在讀取'+requestedName+'的分布…' : requestedName+'目前沒有可顯示的分布。'}</p>
          {!live.length && error && <DirectoryStatus/>}
          {!loading && !!media.length && <button type="button" className="pub-link" onClick={()=>{setFirst('');setSecond('')}}>查看其他媒體</button>}
        </>}
      </section>
      {right && (left || second || !loading) && <section className="pub-card" aria-label="第二家分布">
        <Chart media={others} item={right} publication={publication} label="第二家媒體" onPick={setSecond} onMedia={onMedia}/>
      </section>}
    </div>}
    <p className="pub-note">{method}各家讀者可能不同，無法據此判定哪家媒體更偏向某個陣營。</p>
    {selected && <section className="community-panel">
      <h2>這期與前期能比較嗎？</h2>
      <p>收件日為 {selected.period.slice(-10)}（台灣），招募方式為{selected.recruitment}。題目與媒體範圍版本為 {selected.version}。</p>
      <p>可切換觀察期查看不同日期的結果。相鄰兩期的回顧範圍可能重疊，參與者也可能不同，無法推斷同一批讀者改變了看法。</p>
    </section>}
    <section className="community-panel">
      <h2>這些看法來自誰？</h2>
      <p>統計僅包含在總覽勾選同意並提交的回答。不同社群的參與程度會影響分布，自願樣本無法代表全台民意。</p>
      <p>每家媒體需至少 20 份回覆。任一選項有 1 到 4 份勾選，或未勾選的少於 5 份，就不公開該家分布。通過門檻後仍須人工審核，撤回會取消該期發布。</p>
    </section>
  </main>
}
