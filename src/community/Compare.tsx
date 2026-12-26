import { OPTIONS, summary } from '../model'
import { VERSION, type BallotProps, type Report, type WindowInfo } from './types'

type Props = BallotProps & { reports: Report[]; windowInfo?: WindowInfo }

export function Compare({ period, answers, media, reports, windowInfo }: Props) {
  const { answered } = summary(media, answers)
  if (!answered.length) return null

  const sameWave = windowInfo?.period === period && windowInfo.version === VERSION
  const rows = answered.map(({ id, name }) => ({
    id, name,
    report: sameWave ? reports.find(r => r.id === id && r.total > 0) : undefined,
  }))

  return (
    <section className="community-panel">
      <h2>我的分類與同期結果</h2>
      {!rows.some(row => row.report) ? (
        <p className="community-note">已答的媒體目前沒有同期間、同題目版本且已核准公開的結果。</p>
      ) : (
        <details>
          <summary>查看有多少份回覆也選了我的標籤</summary>
          <p className="community-note">{period}。每個標籤分開計算，總份數含略過。選擇相同的標籤，也可能出於不同的閱讀經驗。</p>
          <p className="community-note">對照只在本機進行，不會加入分享圖卡。</p>
          {rows.map(({ id, name, report }) => (
            <div className="community-row" key={id}>
              <strong>{name}</strong>
              {!report ? <span>同期結果尚未公開</span> : (
                <ul>
                  {OPTIONS.filter(option => answers[id]?.includes(option.id)).map(option => (
                    <li key={option.id}>{option.label}　{report.counts[option.id]} / {report.total} 份</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </details>
      )}
    </section>
  )
}
