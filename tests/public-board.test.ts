import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { readPublic } from '../src/community/usePublic'
import { ResponseBars } from '../src/community/ResponseBars'
import { observationPeriod } from '../src/model'
import { VERSION, type Report } from '../src/community/types'

const yesterday = (days: number) => observationPeriod(new Date(Date.now() - days * 86400_000))
const windowOf = (days: number) => ({ period: yesterday(days), version: VERSION, updatedAt: new Date().toISOString() })
const report: Report = { id:'cna',total:20,sample:null,
  counts:{ blue:10,green:10,red:0,white:0,varies:0,unclear:0,unfamiliar:5,unsure:0,skip:5 } }
const snapshot = { windows:[windowOf(2),windowOf(1)], active:true, paused:false, reports:[report] }
const read = (period = '', previous = '') => readPublic(period, previous, new AbortController().signal)

afterEach(() => { vi.unstubAllGlobals() })

it('follows the latest approved period without credentials or a voting receipt', async () => {
  const request = vi.fn(async (_url:string, _options:RequestInit) => Response.json(snapshot))
  vi.stubGlobal('fetch',request)
  const result = await read()
  expect(request).toHaveBeenCalledTimes(2)
  for (const [url,options] of request.mock.calls) {
    expect(options).toMatchObject({ cache:'no-store', credentials:'omit', redirect:'error' })
    expect(options.headers).toBeUndefined()
    expect(url).toMatch(/^\/api\/community\?period=/)
  }
  const params = new URLSearchParams(request.mock.calls[1][0].split('?')[1])
  expect(params.get('view')).toEqual(yesterday(1))
  expect(result.selected?.period).toEqual(yesterday(1))
  expect(result.reports).toEqual([report])
  await read('', yesterday(1))
  expect(request).toHaveBeenCalledTimes(3)
  expect((await read(yesterday(2))).selected?.period).toBe(yesterday(2))
})

it('withholds counts when the approval disappears between reads', async () => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(Response.json({...snapshot, windows:[]})))
  expect(await read()).toMatchObject({ reports:[], selected:undefined })
})

it.each([
  { paused:true },
  { windows:[{...windowOf(1),version:'old'}] },
  { windows:[windowOf(90),windowOf(0)] },
])('hides expired, incompatible or suspended reports',async change=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...snapshot,...change})))
  expect(await read(yesterday(1))).toMatchObject({ reports:[], windows:[] })
})

it('shows unfilled guides, not a zero percentage, when observations are unavailable',()=>{
  const empty = renderToStaticMarkup(createElement(ResponseBars,{compact:true}))
  expect(empty.match(/尚未公開/g)).toHaveLength(4)
  expect(empty).not.toContain('%')
  const available = renderToStaticMarkup(createElement(ResponseBars,{report}))
  expect(available).toContain('50.0%')
  expect(available).toContain('25.0%')
  expect(available).toContain('略過')
  expect(available).toContain('0.0%')
})
