import { useEffect, useState } from 'react'
import { ALL_MEDIA } from '../catalog'
import { observationPeriod, type Media } from '../model'
import { VERSION, type Report, type Snapshot, type WindowInfo } from './types'

// Historical reports can outlive a directory entry. Only use this list for display.
export function reportMedia(live: readonly Media[], reports: Report[]) {
  return [...live, ...ALL_MEDIA.filter(item => reports.some(r => r.id === item.id && r.total > 0)
    && !live.some(m => m.id === item.id))]
}

type PublicData = Pick<Snapshot, 'active' | 'windows' | 'paused' | 'reports'> & { selected?: WindowInfo }

// Never consult a receipt here. The same public view is available before answering.
async function query(view: string, signal: AbortSignal) {
  const params = new URLSearchParams({ period: observationPeriod(), view })
  const response = await fetch('/api/community?' + params, {
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
  })
  if (!response.ok) throw Error()
  const { active, paused, windows, reports }: Snapshot = await response.json()
  if (typeof active !== 'boolean' || typeof paused !== 'boolean' || !Array.isArray(windows) || !Array.isArray(reports))
    throw Error()
  const today = observationPeriod()
  const cutoff = observationPeriod(new Date(Date.now() - 90 * 86400_000))
  const available = paused ? [] : windows.filter(w => w.version === VERSION &&
    w.period > cutoff && w.period < today && Number.isFinite(Date.parse(w.updatedAt)))
    .sort((a, b) => b.period.localeCompare(a.period))
  const selected = available.find(w => w.period === view)
  return { active, paused, windows: available, selected, reports: selected ? reports : [] }
}

export async function readPublic(period: string, previous: string, signal: AbortSignal): Promise<PublicData> {
  const view = period || previous || observationPeriod()
  const first = await query(view, signal)
  const latest = first.windows[0]
  // While following the latest release, re-check the returned approval list.
  // A withdrawal between requests must remove the chart, even if counts were cached.
  if (period || !latest || latest.period === view) return first
  return query(latest.period, signal)
}

export function usePublic(period = '') {
  const [data, setData] = useState<PublicData>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const offline = typeof location === 'undefined' || location.protocol === 'file:'

  useEffect(() => {
    if (offline) return
    let request: AbortController | undefined
    let last = ''
    async function refresh() {
      if (document.hidden || request) return
      const controller = new AbortController()
      request = controller
      try {
        const result = await readPublic(period, last,
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
        if (controller.signal.aborted) return
        last = result.selected?.period ?? ''
        setData(result)
        setFailed(false)
      } catch {
        if (!controller.signal.aborted) {
          setData(undefined)
          setFailed(true)
        }
      } finally {
        if (request === controller) request = undefined
      }
    }
    function visibility() {
      if (document.hidden) {
        request?.abort()
        request = undefined
        setData(undefined)
      } else void refresh()
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      request?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [period, offline, attempt])

  const state = offline ? '離線版無法查詢' : failed ? '暫時無法讀取分布' : !data ? '正在讀取分布…'
    : data.paused ? '目前暫停發布' : !data.windows.length ? '尚無公開結果'
    : period && !data.windows.some(w => w.period === period) ? '此期已下架或到期'
    : data.selected?.period === (period || data.windows[0].period) ? '' : '正在更新分布…'
  return {
    data, state, failed, retry: () => setAttempt(n => n + 1),
    selected: state ? undefined : data?.selected,
    reports: !state && data ? data.reports : [],
  }
}
