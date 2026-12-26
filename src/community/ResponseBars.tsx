import { OPTIONS } from '../model'
import type { Report } from './types'

export function ResponseBars({ report, compact = false }: { report?: Report; compact?: boolean }) {
  return <dl className="pub-bars">
    {(compact ? OPTIONS.slice(0,4) : OPTIONS).map(({ id, label }) => {
      const ratio = report ? (report.counts[id] / report.total * 100).toFixed(1) + '%' : undefined
      return <div key={id} data-choice={id}>
        <dt>{label}</dt>
        <dd>
          <span className="pub-track" aria-hidden="true">
            {report && <span style={{ width: ratio }} />}
          </span>
          <span>{ratio ?? <><span aria-hidden="true">—</span><span className="sr-only">尚未公開</span></>}</span>
          {!compact && report && <span>{report.counts[id]} 份</span>}
        </dd>
      </div>
    })}
  </dl>
}
