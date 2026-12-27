import { expect, it, vi } from 'vitest'
import { loadRanking } from '../server/ranking.ts'

const now = Date.parse('2026-12-01T01:00:00Z')
const sites = Array.from({length:30},(_,i)=>({
  rank:i+1, domain:'news'+i+'.example.org', name:' 媒體 '+i+' ',
  topics:['新聞','分類'], group:'unneeded', taiwanVisits:i===29 ? null : 1.5,
  taiwanBasis:i===29 ? null : i===28 ? 'bound' : 'measured',
}))
const data = {month:'202611',topic:'新聞',exclude:['非台灣'],source:null,sites}

it('只取台灣新聞前 30 名，保留來源名次、百萬次單位與缺值，不轉送額外分類',async()=>{
  const request = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
    expect(String(url)).toBe('https://site.observe.tw/api/v1/rankings?topic=%E6%96%B0%E8%81%9E&exclude=%E9%9D%9E%E5%8F%B0%E7%81%A3')
    expect(init?.redirect).toBe('error')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    return Response.json({...data,sites:[...sites,{rank:31}]})
  })
  const load = loadRanking(request,()=>now)
  expect(await load()).toStrictEqual({
    month:'202611',fetchedAt:new Date(now).toISOString(),
    sites:sites.map(({rank,domain,name,taiwanVisits,taiwanBasis})=>({rank,domain,name:name.trim(),taiwanVisits,taiwanBasis})),
  })
})

it('拒絕錯誤的篩選、月份、缺列、重複或不安全的來源，不用後面的網站遞補',async()=>{
  const invalid = [
    {topic:'財經'},{exclude:[]},{exclude:['非台灣','社群']},{source:'tag'},
    {month:'202613'},{month:'202701'},{month:'20261'},{sites:sites.slice(1)},
    ...[{rank:2},{domain:sites[1].domain},{domain:'news.localhost'},{domain:'127.0.0.1'},
      {domain:'user@host.tw'},{domain:'news.tw/path'},{domain:'bad-.tw'},
      {topics:['新聞','非台灣']},{topics:[]},{name:' '},{taiwanVisits:-1},
      {taiwanVisits:'0'},{taiwanBasis:'guessed'},
    ].map(change=>({sites:[{...sites[0],...change},...sites.slice(1),{rank:31}]})),
  ]
  for (const change of invalid) {
    const load = loadRanking(async()=>Response.json({...data,...change}),()=>now)
    await expect(load()).rejects.toThrow('Invalid')
  }
})

it('合併同時查詢，一小時後重新讀取，失敗時不沿用舊榜並於一分鐘後重試',async()=>{
  let clock = now
  const request = vi.fn(async()=>Response.json(data))
  const load = loadRanking(request,()=>clock)
  const [a,b] = await Promise.all([load(),load()])
  expect(a).toEqual(b)
  clock += 3599999
  expect(await load()).toEqual(a)
  expect(request).toHaveBeenCalledTimes(1)
  clock++
  request.mockResolvedValueOnce(new Response(null,{status:503}))
  await expect(load()).rejects.toThrow('unavailable')
  clock += 59999
  await expect(load()).rejects.toThrow('unavailable')
  expect(request).toHaveBeenCalledTimes(2)
  clock++
  expect((await load()).fetchedAt).toBe(new Date(clock).toISOString())
  expect(request).toHaveBeenCalledTimes(3)
})
