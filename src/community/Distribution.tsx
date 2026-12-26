import { OPTIONS, QUESTION, type Media } from '../model'
import { Sample } from './Sample'
import type { Report } from './types'

export function Distribution({ reports, media }: { reports: Report[]; media: readonly Media[] }) {
  const visible = reports.flatMap(report => {
    const item = media.find(item => item.id === report.id)
    return item && report.total > 0 ? [{ name: item.name, report }] : []
  })
  return (
    <section className="community-panel">
      <h2>各家媒體的回覆分布</h2>
      <p>{QUESTION}</p>
      <p className="community-note">為避免推知個人回答，單家回覆未滿 20 份、任一選項只有 1 至 4 份勾選，或未勾選的少於 5 份時，該家整份分布都不公開。</p>
      {visible.length === 0 ? <p>本期尚無可公開的分布。</p> :
        <p>各選項的分母是該家媒體的回覆份數，含略過，不含未作答。每份只計一次，可複選的選項分別計入，比例相加可能超過 100%。</p>}
      {visible.map(({ name, report }) => (
        <div key={report.id} className="community-bars">
          <h3>{name} · {report.total} 份回覆</h3>
          {OPTIONS.map(({ id, label }) => {
            const count = report.counts[id]
            const percent = count / report.total * 100
            return (
              <div key={id}>
                <div className="community-row">
                  <span>{label}</span>
                  <span>{count} / {report.total}（{percent.toFixed(1)}%）</span>
                </div>
                <div className="community-bar" aria-hidden="true" style={{ width: `${percent}%` }} />
              </div>
            )
          })}
          <Sample report={report} />
        </div>
      ))}
    </section>
  )
}
