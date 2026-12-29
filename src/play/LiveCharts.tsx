import { useEffect, useState } from 'react'
import { ArrowRight, ChevronDown, CircleHelp, Search, X } from 'lucide-react'
import { ALL_MEDIA } from '../catalog'
import { LIVE_DAYS, type LiveKind, type LivePublic } from '../liveContract'
import { Logo, matchesMedia, media, recommended } from './Logo'
import { labels as scaleLabels } from './scale'
import { tierColors, tierLabels } from './tierPoster'

const levels = {
  scale: { labels: scaleLabels, colors: ['#2860d7', '#8cbaff', '#b4bfcc', '#69d4b0', '#008467'] },
  tiers: { labels: tierLabels, colors: tierColors },
}
// Display choice only. All counts, including the first response, stay public.
export const barMinimum = 5
const format = (n: number) => n.toLocaleString('zh-TW')
const sum = (values: number[]) => values.reduce((n, value) => n + value, 0)
const rank = new Map(recommended.map((id, i) => [id, i]))

function validate(data: LivePublic) {
  const seen = new Set<string>()
  if (typeof data.active !== 'boolean' || !Array.isArray(data.rows)) throw Error()
  for (const { mediaId, counts } of data.rows) {
    if (
      seen.has(mediaId) ||
      !ALL_MEDIA.some((item) => item.id === mediaId) ||
      !Array.isArray(counts) ||
      counts.length !== 5 ||
      !counts.every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      throw Error()
    seen.add(mediaId)
  }
  return data
}

// Public reads carry neither the Google session nor any old submission receipt.
// Discard an in-flight snapshot when a write or a change of game invalidates it.
export function useLiveChart(kind: LiveKind) {
  const [state, set] = useState<{ kind: LiveKind; data?: LivePublic; failed?: boolean }>()
  const [attempt, bump] = useState(0)
  const retry = () => bump((n) => n + 1)
  useEffect(() => {
    let controller: AbortController | undefined
    async function refresh() {
      if (document.hidden || controller) return
      const request = new AbortController()
      controller = request
      try {
        const reply = await fetch('/api/live/' + kind, {
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(9000)]),
        })
        if (!reply.ok) throw Error()
        const data = validate(await reply.json())
        if (!request.signal.aborted) set({ kind, data })
      } catch {
        if (!request.signal.aborted) set({ kind, failed: true })
      } finally {
        if (controller === request) controller = undefined
      }
    }
    function restart() {
      controller?.abort()
      controller = undefined
      void refresh()
    }
    void refresh()
    const timer = setInterval(refresh, 5000)
    window.addEventListener('lean-live-change', restart)
    document.addEventListener('visibilitychange', restart)
    return () => {
      controller?.abort()
      clearInterval(timer)
      window.removeEventListener('lean-live-change', restart)
      document.removeEventListener('visibilitychange', restart)
    }
  }, [kind, attempt])
  const { data, failed } = state?.kind === kind ? state : {}
  const rows = (data?.rows ?? []).filter((row) => sum(row.counts) > 0)
  const counts = levels[kind].labels.map((_, i) => rows.reduce((n, row) => n + row.counts[i], 0))
  return { kind, rows, data, failed, retry, counts, ...levels[kind] }
}
type Chart = ReturnType<typeof useLiveChart>

export function SummaryChart({ chart, explain }: { chart: Chart; explain: () => void }) {
  const { labels, colors, counts, rows, data, failed, retry } = chart
  const total = sum(counts)
  // One account can rate every outlet, so the pooled count alone isn't
  // evidence of more than one contributor. Use only public per-outlet totals.
  const showBars = rows.some((row) => sum(row.counts) >= barMinimum)
  const max = Math.max(...counts, 1)
  return (
    <section className="dh-summary" aria-label="讀者即時統計">
      <div className="pl-row">
        <div className="dh-total" aria-live="polite">
          <strong>{data ? format(total) : '—'}</strong> 筆評分
          {!!total && <span>{rows.length === 1 ? '單一媒體' : rows.length + ' 家加總'}</span>}
        </div>
        <button className="dh-method" aria-label="查看統計方式" onClick={explain}>
          {data && (
            <>
              <i data-active={data.active} />
              {data.active ? '即時' : '暫停收件'}
            </>
          )}
          <CircleHelp size={16} aria-hidden />
        </button>
      </div>
      <div
        className="dh-chart"
        data-empty={!total}
        data-few={total > 0 && !showBars}
        role="group"
        aria-label={chart.kind === 'scale' ? '立場評分分布' : '從夯到拉評分分布'}
      >
        {labels.map((label, i) => (
          <div key={label} className="dh-column">
            <div className="dh-track">
              {!!total && <b>{format(counts[i])}</b>}
              {showBars && counts[i] > 0 && (
                <div
                  className="dh-bar"
                  style={{ background: colors[i], height: (counts[i] / max) * 100 + '%' }}
                />
              )}
            </div>
            <span>
              <i style={{ background: colors[i] }} />
              {label}
            </span>
          </div>
        ))}
        {!total && (
          <div className="dh-message" role="status">
            {failed ? (
              <>
                暫時讀不到統計{' '}
                <button className="dh-retry" onClick={retry}>
                  重試
                </button>
              </>
            ) : !data ? (
              '讀取中…'
            ) : data.active ? (
              '還沒有評分，等你投第一票'
            ) : (
              '尚無評分，仍可試玩'
            )}
          </div>
        )}
      </div>
      <p className="dh-caption">近 {LIVE_DAYS} 天收件 · 每帳號每家一票 · 非民調</p>
    </section>
  )
}

export function Comparisons({
  chart,
  rate,
  done,
}: {
  chart: Chart
  rate: (id: string) => void
  done: (id: string) => boolean
}) {
  const { labels, colors, rows } = chart
  const [filter, search] = useState('')
  const [filtering, showFilter] = useState(false)
  const [limit, more] = useState(6)
  const matches = rows
    .map((row) => {
      const current = media.find((item) => item.id === row.mediaId)
      return {
        ...row,
        item: current ?? ALL_MEDIA.find((item) => item.id === row.mediaId)!,
        current,
        total: sum(row.counts),
        choice: row.counts.indexOf(1),
      }
    })
    .filter(({ item }) => matchesMedia(item, filter))
    .sort(
      (a, b) =>
        b.total - a.total ||
        (rank.get(a.mediaId) ?? Infinity) - (rank.get(b.mediaId) ?? Infinity) ||
        a.item.name.localeCompare(b.item.name, 'zh-TW'),
    )
  const visible = matches.slice(0, limit)
  return (
    <section className="dh-comparisons">
      <div className="pl-row">
        <h2>各家分布</h2>
        {!filtering && rows.length > 12 && (
          <button className="pl-link" onClick={() => showFilter(true)}>
            <Search size={16} aria-hidden /> 篩選分布
          </button>
        )}
        {filtering && (
          <div className="dh-search dh-filter">
            <Search size={17} aria-hidden />
            <input
              autoFocus
              type="search"
              aria-label="搜尋已有評分的媒體"
              placeholder="篩選分布"
              value={filter}
              onChange={(e) => {
                search(e.target.value)
                more(6)
              }}
            />
            <button
              className="pl-icon"
              aria-label="關閉分布篩選"
              onClick={() => {
                search('')
                showFilter(false)
              }}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}
      </div>
      <div className="dh-splits">
        {visible.map(({ item, mediaId, counts, current, total, choice }) => (
          <details key={mediaId}>
            <summary>
              {current && <Logo media={current} size={28} />}
              <strong>{item.name}</strong>
              <span>
                {total === 1 && (
                  <span className="dh-choice">
                    <i style={{ background: colors[choice] }} />
                    {labels[choice]}
                  </span>
                )}
                {total < barMinimum ? (
                  <span className="dh-single">僅 {total} 筆</span>
                ) : (
                  format(total) + ' 筆'
                )}
              </span>
              <ChevronDown size={16} aria-hidden />
              {total >= barMinimum && (
                <span className="dh-split" aria-hidden>
                  {counts.map((n, i) => (
                    <i key={i} style={{ background: colors[i], width: (n / total) * 100 + '%' }} />
                  ))}
                </span>
              )}
            </summary>
            <div className="dh-breakdown">
              <dl>
                {labels.map((label, i) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{format(counts[i])} 筆</dd>
                  </div>
                ))}
              </dl>
              {current && (
                <button
                  className="pl-link dh-rate"
                  aria-label={(done(mediaId) ? '改答' : '評一評') + item.name}
                  onClick={() => rate(mediaId)}
                >
                  {done(mediaId) ? '改答' : '換我評'} <ArrowRight size={15} aria-hidden />
                </button>
              )}
            </div>
          </details>
        ))}
      </div>
      {!matches.length && <p role="status">查無符合的評分。</p>}
      {matches.length > limit && (
        <button className="pl-link dh-more" onClick={() => more(limit + 6)}>
          顯示更多 <ChevronDown size={16} />
        </button>
      )}
    </section>
  )
}
