import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { UsersRound, X } from 'lucide-react'
import type { WindowInfo } from '../community/types'
import { observationPeriod } from '../model'
import { FriendResults, comparePrivacy, type Drafts } from './FriendResults'
import { Logo, matchesMedia, media } from './Logo'
import { labels as scaleLabels, type Ratings as ScaleRatings } from './scale'
import { tierColors, tierLabels } from './tierPoster'
import { useSheetBack } from './useSheetBack'
import './TierPublic.css'

type Ratings = Record<string, number>
type Snapshot = {
  period: string
  active: boolean
  paused: boolean
  view: string | null
  windows: WindowInfo[]
  reports: { id: string; total: number; counts: number[] }[]
  current: { revision: number } | null
  withdrawn?: boolean
  closed?: boolean
}
const surveys = {
  tier: {
    title: '大家怎麼排',
    version: 'tiers-v1',
    endpoint: '/api/tiers',
    subject: '評價',
    labels: tierLabels,
    colors: tierColors,
  },
  scale: {
    title: '媒體立場統計與匿名提交',
    version: 'scale-v1',
    endpoint: '/api/scale',
    subject: '立場標註',
    labels: scaleLabels,
    colors: ['#2254ca', '#a5ccff', '#e7ebf1', '#99e7c8', '#007855'],
  },
} as const
type Scope = keyof typeof surveys
type CommunityProps =
  | { scope: 'tier'; ratings: Ratings }
  | { scope: 'scale'; ratings: ScaleRatings; period: string }
const date = (period: string) => period.slice(-10)
const cutoff = () => observationPeriod(new Date(Date.now() - 90 * 86400_000))

function Badge({ scope, level }: { scope: Scope; level: number }) {
  const { labels, colors } = surveys[scope]
  const color = scope === 'scale' && (level === 0 || level === 4) ? 'white' : undefined
  return (
    <b className="tp-badge" style={{ background: colors[level], color }}>
      {labels[level]}
    </b>
  )
}

export function Friends(drafts: Drafts & { active?: boolean; initialCard?: string }) {
  return (
    <section className="tp-friends">
      <FriendResults {...drafts} mode="tier" />
    </section>
  )
}

function receipt(prefix: string, period: string, create = false) {
  const key = prefix + period
  try {
    const saved = localStorage.getItem(key)
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved
    if (create) {
      const bytes = crypto.getRandomValues(new Uint8Array(32))
      const token = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(key, token)
      return receipt(prefix, period)
    }
  } catch {
    /* Reading remains available without persistent storage. */
  }
  return null
}

function periods(prefix: string) {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .filter((p) => /^\d{4}\/\d\d\/\d\d – \d{4}\/\d\d\/\d\d$/.test(p) && p > cutoff() && receipt(prefix, p))
      .sort()
      .reverse()
  } catch {
    return []
  }
}

const request: RequestInit = {
  cache: 'no-store',
  credentials: 'omit',
  redirect: 'error',
  referrerPolicy: 'origin',
}
async function query(
  endpoint: string,
  period: string,
  token: string | null,
  signal: AbortSignal,
): Promise<Snapshot> {
  const response = await fetch(endpoint + '?' + new URLSearchParams({ period }), {
    ...request,
    signal,
    headers: token ? { 'X-Lean-Receipt': token } : {},
  })
  if (!response.ok) throw Error()
  const data: Snapshot = await response.json()
  if (
    data.period !== period ||
    typeof data.active !== 'boolean' ||
    typeof data.paused !== 'boolean' ||
    !Array.isArray(data.windows) ||
    !Array.isArray(data.reports)
  )
    throw Error()
  return data
}

function published(scope: Scope, snapshot: Snapshot) {
  const { version } = surveys[scope]
  const window = snapshot.windows.find(
    (w) =>
      w.period === snapshot.view &&
      w.version === version &&
      w.period > cutoff() &&
      w.period < observationPeriod(),
  )
  const reports = window
    ? snapshot.reports.filter(
        ({ counts, total }) =>
          Number.isSafeInteger(total) &&
          total >= 20 &&
          Array.isArray(counts) &&
          counts.length === 5 &&
          counts.every((n) => Number.isSafeInteger(n) && (n === 0 || (n >= 5 && total - n >= 5))) &&
          counts.reduce((a, b) => a + b, 0) === total,
      )
    : []
  return { window, reports }
}

export function PublicResults({ scope, start }: { scope: Scope; start: (id: string) => void }) {
  const [snapshot, set] = useState<Snapshot>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const { endpoint } = surveys[scope]
  useEffect(() => {
    const abort = new AbortController()
    let pending = false
    async function update() {
      if (pending || document.hidden) return
      pending = true
      const period = observationPeriod()
      try {
        const result = await query(
          endpoint,
          period,
          null,
          AbortSignal.any([abort.signal, AbortSignal.timeout(9000)]),
        )
        if (!abort.signal.aborted) {
          set(result)
          fail(false)
        }
      } catch {
        if (!abort.signal.aborted) {
          set(undefined)
          fail(true)
        }
      } finally {
        pending = false
      }
    }
    void update()
    const timer = setInterval(update, 30000)
    document.addEventListener('visibilitychange', update)
    return () => {
      abort.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [endpoint, attempt])
  if (failed)
    return (
      <p role="alert">
        暫時讀不到統計。
        <button className="dh-retry" onClick={() => retry(attempt + 1)}>
          重試
        </button>
      </p>
    )
  if (!snapshot) return <p role="status">讀取統計中…</p>
  return <Distribution snapshot={snapshot} scope={scope} ratings={{}} home={start} />
}

function Distribution({
  scope,
  snapshot,
  ratings,
  home,
}: {
  scope: Scope
  snapshot: Snapshot
  ratings: Ratings
  home?: (id: string) => void
}) {
  const [filter, search] = useState('')
  const { colors, labels, subject } = surveys[scope]
  if (snapshot.paused) return <p>群體{subject}暫停發布。</p>
  const { window, reports } = published(scope, snapshot)
  if (home && (!window || !reports.length))
    return (
      <p className="dh-message">尚無通過審核的{subject}。每家滿 20 份並符合隱私門檻後，由人工審核發布。</p>
    )
  if (!window || !reports.length) return <p>尚無通過審核的公開{subject}。</p>
  const visible = media.flatMap((item) => {
    const report = reports.find((entry) => entry.id === item.id)
    return report && matchesMedia(item, filter) ? [{ item, ...report }] : []
  })
  return (
    <section>
      {home && (
        <strong className="dh-total">
          {reports.length} 家媒體 · {reports.reduce((n, r) => n + r.total, 0).toLocaleString('zh-TW')} 則
          {subject}
        </strong>
      )}
      <p>
        {date(window.period)} 收件 · {window.recruitment}，不代表整體民意。
      </p>
      {(reports.length > 5 || filter) && (
        <input
          aria-label="篩選已公開媒體"
          type="search"
          value={filter}
          placeholder="篩選已公開媒體"
          onChange={(event) => search(event.target.value)}
        />
      )}
      {!visible.length && <p role="status">查無該媒體的公開{subject}。</p>}
      <div className="tp-results" tabIndex={!home && visible.length > 2 ? 0 : undefined}>
        {visible.map(({ item, id, total, counts }) => (
          <div className="tp-dist" key={id}>
            <div className="pl-row">
              <Logo media={item} size={24} />
              {home ? (
                <button className="dh-rate" onClick={() => home(id)} aria-label={'評一評' + item.name}>
                  {item.name} ↗
                </button>
              ) : (
                <b>{item.name}</b>
              )}
              <small>
                {total} 份{id in ratings && (scope === 'scale' ? ' · 我選' : ' · 我排') + labels[ratings[id]]}
              </small>
            </div>
            <div className="tp-bar" aria-hidden="true">
              {counts.map((count, i) => (
                <span key={i} style={{ background: colors[i], width: (count / total) * 100 + '%' }} />
              ))}
            </div>
            <dl>
              {counts.map((count, i) => (
                <div key={i}>
                  <dt>
                    <Badge scope={scope} level={i} />
                  </dt>
                  <dd>{count} 份</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  )
}

function Community(props: CommunityProps) {
  const { scope, ratings } = props
  const { version, endpoint, subject } = surveys[scope]
  const prefix = 'lean.community.' + version + '.'
  const local = scope === 'scale' ? '本機答案' : '本機排法'
  const [data, setData] = useState<Snapshot>()
  const [failed, fail] = useState(false)
  const [attempt, refresh] = useState(0)
  const [pending, busy] = useState(false)
  const [notice, message] = useState('')
  const receiptStatus = useRef<HTMLDivElement>(null)
  const [consent, agree] = useState('')
  const period = props.scope === 'scale' ? props.period : observationPeriod()
  const selected = media.flatMap((item) => {
    const level = ratings[item.id]
    return typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 4
      ? [{ item, level }]
      : []
  })
  const draft = Object.fromEntries(selected.map(({ item, level }) => [item.id, level]))
  const signature = JSON.stringify([version, period, draft, data?.current?.revision])
  const checked = consent === signature
  const saved = periods(prefix)
  const retry = () => refresh((n) => n + 1)
  useEffect(() => {
    if (pending) return
    let job: AbortController | undefined
    async function read() {
      if (document.hidden || job) return
      const token = receipt(prefix, period)
      const controller = new AbortController()
      job = controller
      try {
        const snapshot = await query(
          endpoint,
          period,
          token,
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        )
        if (controller.signal.aborted) return
        if (snapshot.withdrawn && token && receipt(prefix, period) === token)
          localStorage.removeItem(prefix + period)
        setData(snapshot)
        fail(false)
      } catch {
        if (!controller.signal.aborted) {
          setData(undefined)
          fail(true)
          agree('')
        }
      } finally {
        if (job === controller) job = undefined
      }
    }
    function storage(e: StorageEvent) {
      if (e.key && !e.key.startsWith(prefix)) return
      agree('')
      setData(undefined)
      retry()
    }
    function visibility() {
      if (document.hidden) {
        job?.abort()
        job = undefined
        setData(undefined)
        agree('')
      } else void read()
    }
    void read()
    const timer = setInterval(read, 30000)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('storage', storage)
    return () => {
      job?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('storage', storage)
    }
  }, [endpoint, prefix, period, pending, attempt])

  async function send(action: 'submit' | 'withdraw', target: string) {
    const submit = action === 'submit'
    if (pending || (submit && (!checked || !selected.length || !data?.active || target !== data.period)))
      return
    if (
      !submit &&
      !window.confirm('撤回 ' + date(target) + ' 提交的整份' + subject + '？' + local + '會保留。')
    )
      return
    busy(true)
    agree('')
    message(submit ? '提交中…' : '撤回中…')
    try {
      // Retain the independent management token before sending, even when the reply gets lost.
      const create = () => receipt(prefix, target, submit && target === observationPeriod() && !data?.current)
      const token = navigator.locks ? await navigator.locks.request(prefix + target, create) : create()
      if (submit && target !== observationPeriod()) return message('觀察期已變更，尚未送出。')
      if (!token) return message('尚未送出，請確認瀏覽器允許儲存管理憑證。')
      let revision = data?.current?.revision ?? 0
      if (!submit) {
        const check = await query(endpoint, target, token, AbortSignal.timeout(10000))
        if (!check.current) {
          if (!check.withdrawn && !(check.closed === true && check.current === null))
            return message('暫時查無送件紀錄，保留憑證供稍後確認。')
          if (receipt(prefix, target) === token) localStorage.removeItem(prefix + target)
          return message(check.withdrawn ? '已撤回。' : '本期已結束，查無送件紀錄。')
        }
        revision = check.current.revision
      }
      const response = await fetch(endpoint, {
        ...request,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          period: target,
          version,
          receipt: token,
          revision,
          ...(submit && { consent: true, answers: draft }),
        }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok || result.ok !== true || result.revision !== revision + 1) throw Error()
      if (!submit && receipt(prefix, target) === token) localStorage.removeItem(prefix + target)
      message(submit ? '已提交，審核後才可能公開分布。' : '已撤回，' + local + '已保留。')
      setData(undefined)
    } catch {
      message('無法確認結果。請重新讀取後再試。')
    } finally {
      busy(false)
      retry()
      requestAnimationFrame(() => receiptStatus.current?.focus())
    }
  }

  return (
    <>
      {data && <Distribution scope={scope} snapshot={data} ratings={draft} />}
      {!pending &&
        !data &&
        (failed ? (
          <div className="pl-row" role="status">
            暫時無法讀取群體{subject}。
            <button className="pl-link" type="button" onClick={retry}>
              重試
            </button>
          </div>
        ) : (
          <p role="status">讀取中…</p>
        ))}
      <div role="status" ref={receiptStatus} tabIndex={-1}>
        {notice}
      </div>
      {saved.length > 0 && (
        <details className="pl-detail" open>
          <summary>管理這個瀏覽器的送件</summary>
          {saved.map((p) => (
            <div className="pl-row" key={p}>
              {date(p)}
              {p === period && data?.current && ' · 已提交'}
              <button
                type="button"
                className="pl-link"
                disabled={pending}
                onClick={() => send('withdraw', p)}
                aria-label={'撤回 ' + date(p) + ' 的' + subject}
              >
                撤回{subject}
              </button>
            </div>
          ))}
        </details>
      )}
      {data &&
        data.period === period &&
        (period !== observationPeriod() || data.closed ? (
          <p>觀察期已結束。重新整理後可重新作答，原有草稿會清除。</p>
        ) : data.active ? (
          selected.length ? (
            <details className="pl-detail">
              <summary>
                自願提交我的{subject} · {selected.length} 家
              </summary>
              <small>觀察期　{period}</small>
              {scope === 'scale' && <p>包含所有已標註的媒體，不受圖卡選取範圍影響。</p>}
              <ul className="tp-check" tabIndex={selected.length > 2 ? 0 : undefined}>
                {selected.map(({ item, level }) => (
                  <li key={item.id}>
                    <Logo media={item} size={24} />
                    {item.name}
                    <Badge scope={scope} level={level} />
                  </li>
                ))}
              </ul>
              <p>每家至少 20 份，通過隱私檢查與人工審核才公布分布。個人{subject}不公開。</p>
              <p>
                送出以上媒體和{subject}、期間、版本、同意紀錄及隨機憑證，不含帳號
                {scope === 'scale' ? '、署名與從夯到拉評價' : '與藍綠回答'}。自收件日（台北時間）起保存最多 90
                天。限此瀏覽器憑證撤回，共用者也能撤回。清除網站資料後無法找回。
              </p>
              {data.current && <b>更新會取代今天已送出的整份{subject}。</b>}
              <label className="tp-agree">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={pending}
                  onChange={(e) => agree(e.target.checked ? signature : '')}
                />
                我同意加入群體統計
              </label>
              <button
                className="pl-btn pl-main"
                type="button"
                disabled={pending || !checked}
                onClick={() => send('submit', period)}
              >
                {data.current ? '更新' : '提交'}
                {subject}
              </button>
            </details>
          ) : (
            <p>{scope === 'scale' ? '標註' : '排好'}一家後可以自願提交。</p>
          )
        ) : (
          <p>目前暫停收件。</p>
        ))}
    </>
  )
}

function CommunityDetails(props: CommunityProps) {
  const [open, toggle] = useState(false)
  return (
    <details
      className="pl-detail tp-community"
      data-scope={props.scope}
      onToggle={(event) => {
        if (event.target === event.currentTarget) toggle(event.currentTarget.open)
      }}
    >
      <summary>{surveys[props.scope].title}</summary>
      {open && <Community {...props} />}
    </details>
  )
}

export function ScalePublic({ answers, period }: { answers: ScaleRatings; period: string }) {
  return <CommunityDetails scope="scale" ratings={answers} period={period} />
}

export function TierCommunity({ ratings }: { ratings: Ratings }) {
  return <CommunityDetails scope="tier" ratings={ratings} />
}

export default function TierPublic({ ratings, ...drafts }: Drafts) {
  const [open, toggle] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = surveys.tier.title
  useSheetBack(open, () => dialog.current?.close())
  useLayoutEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  return (
    <>
      <button type="button" className="tp-button" aria-haspopup="dialog" onClick={() => toggle(true)}>
        <UsersRound size={18} aria-hidden />
        {title}
      </button>
      {open && (
        <dialog ref={dialog} aria-label={title} className="tp-dialog" onClose={() => toggle(false)}>
          <div className="pl-row pl-head">
            <b>{title}</b>
            <button type="button" aria-label={'關閉' + title} onClick={() => dialog.current?.close()}>
              <X size={20} />
            </button>
          </div>
          <Community scope="tier" ratings={ratings} />
          <small>僅在本機比對。{comparePrivacy}</small>
          <Friends ratings={ratings} {...drafts} />
        </dialog>
      )}
    </>
  )
}
