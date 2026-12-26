import { useState } from 'react'
import { OPTIONS, QUESTION, type Media } from '../model'
import { VERSION, type Report, type WindowInfo } from './types'

type Props = { reports: Report[]; media: readonly Media[]; windowInfo: WindowInfo }
const rowLabel = { position: 'sticky', left: 0, background: 'var(--surface)', textAlign: 'left' } as const

export function Parallel({ reports, media, windowInfo }: Props) {
  const [selected, setSelected] = useState<string[]>([])
  const { period, version, updatedAt, recruitment } = windowInfo
  const available = media.flatMap(item => {
    const report = reports.find(row => row.id === item.id && row.total > 0)
    return report ? [{ item, report }] : []
  })
  const columns = available.filter(({ item }) => selected.includes(item.id))

  return (
    <section className="community-panel">
      <h2>同期媒體比較</h2>
      {version !== VERSION ? <p>本期題目或品牌範圍版本不同，無法比較。</p> :
        available.length < 2 ? <p>本期公開結果不足兩家，無法比較。</p> : <>
          <p>{QUESTION}</p>
          <fieldset style={{ border: 0, padding: 0, minWidth: 0 }}>
            <legend>{period}　請勾選兩家以上的媒體</legend>
            <div className="community-row">
              {available.map(({ item: { id, name } }) => (
                <label className="btn" key={id}>
                  <input type="checkbox" checked={selected.includes(id)} onChange={event =>
                    setSelected(event.target.checked ? [...selected, id] : selected.filter(value => value !== id))
                  } />{name}
                </label>
              ))}
            </div>
          </fieldset>
          <p role="status">已選 {columns.length} 家{columns.length >= 2 && '，下表可左右捲動。'}</p>
          {columns.length >= 2 && <>
            <div role="region" aria-label="同期回覆分布" tabIndex={0} style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', textAlign: 'right', whiteSpace: 'nowrap', borderSpacing: '0.6em 0.4em' }}>
                <caption>{period}　讀者回覆占比（含略過）</caption>
                <thead><tr>
                  <th scope="col" style={rowLabel}>選項</th>
                  {columns.map(({ item }) => <th key={item.id} scope="col">{item.name}</th>)}
                </tr></thead>
                <tbody>
                  <tr>
                    <th scope="row" style={rowLabel}>回覆份數</th>
                    {columns.map(({ report }) => <td key={report.id}>{report.total} 份</td>)}
                  </tr>
                  {OPTIONS.map(({ id, label }) => (
                    <tr key={id}>
                      <th scope="row" style={rowLabel}>{label}</th>
                      {columns.map(({ report }) => (
                        <td key={report.id}>
                          {(report.counts[id] / report.total * 100).toFixed(1)}%
                          <br /><small>{report.counts[id]} 份</small>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>全表更新於 <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</time>（臺灣時間）</p>
            <p className="community-note">各家填答者與接觸經驗可能不同。自願回覆無法代表全台民意，也不宜據此替媒體排名。</p>
            <details>
              <summary>計算方式、來源與收錄範圍</summary>
              <p>資料來自{recruitment}的讀者回覆（{version}），未納入模型分析。每個選項的勾選份數除以該家回覆份數，含略過，不含未作答。可複選，合計可能超過 100%。</p>
              <p>本期僅按品牌統計，無法分開比較各類媒體或頻道。</p>
              {columns.map(({ item }) => <p key={item.id}><strong>{item.name}</strong>　{item.scope}</p>)}
            </details>
          </>}
        </>}
    </section>
  )
}
