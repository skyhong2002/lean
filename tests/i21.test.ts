import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Timeline } from '../src/community/Timeline'
import { VERSION, type WindowInfo } from '../src/community/types'
import { readPublic } from '../src/community/usePublic'
import { observationPeriod } from '../src/model'

function wave(day: string): WindowInfo {
  const start = day + 'T00:00:00+08:00'
  return {
    period: observationPeriod(new Date(start)), start, end: day + 'T23:59:59+08:00',
    updatedAt: day + 'T16:30:00Z', version: VERSION, recruitment: '自願參與',
  }
}

const current = wave('2026-12-31')
const earlier = { ...wave('2026-12-29'), version: 'media-v0' }
const later = { ...wave('2027-01-01'), recruitment: '社群邀請' }
const windows = [earlier, later, current]

it('keeps overlapping recall windows separate and identifies each break in comparability', () => {
  const html = renderToStaticMarkup(createElement(Timeline, { windows, period: current.period, onChange: vi.fn() }))
  expect(html.match(/<option[^>]*>[^<]+/g)?.map(option => option.split('>')[1]))
    .toEqual([later.period, current.period, earlier.period])
  expect(html).toContain('本期與上一期的題意或品牌範圍不同')
  expect(html).toContain('本期與下一期的招募方式不同')
  expect(html).toContain('各期參與者可能不同')
})

it('does not substitute a nearby report for a missing day inside overlapping windows', async () => {
  const period = wave('2026-12-30').period
  const html = renderToStaticMarkup(createElement(Timeline, { windows, period, onChange: vi.fn() }))
  expect(html).toContain('這段觀察期尚無公開結果')
  expect(html).not.toContain('最後更新')
  vi.useFakeTimers({ now: new Date('2027-01-03T00:00:00+08:00') })
  vi.stubGlobal('fetch', async () => Response.json({
    windows, active: true, paused: false, reports: [{ id: 'cna', total: 25 }],
  }))
  try {
    const result = await readPublic(period, current.period, new AbortController().signal)
    expect(result.windows.map(w => w.period)).toEqual([later.period, current.period])
    expect(result.selected).toBeUndefined()
    expect(result.reports).toEqual([])
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
