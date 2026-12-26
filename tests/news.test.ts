import { afterEach, expect, it, vi } from 'vitest'
import { loadNews, newsFeed } from '../server/news.ts'

const generatedAt = '2026-01-01T12:00:00.000Z'
const now = Date.parse(generatedAt)
const article = {
  id:1, media:'example_press', mediaTitle:'測試報', title:'報導甲',
  publishedAt:'2026-01-01T11:00:00.000Z', url:'https://news.example.org/article/1',
}
const row = {...article, camp:'blue', text:'private', authors:['name'], image:'private', tags:['tag']}
const board = {generatedAt, articles:[row], visitors:['private']}
const hours = [1,0,3,0,0,0,9,3,1,1,8,8]
const event = {
  major:['交通','列車'], href:'/eve/12/', counts:{day:0,hour:8,hours}, articles:[row], coverage:{camps:{}},
}
const scenes = {generatedAt,eventHour:'2026-01-01T11:00:00.000Z',events:[event]}

afterEach(()=>{
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('只轉送各家標題、來源、原文、時間與事件的近 24 小時發稿數',()=>{
  expect(newsFeed(board,scenes,now)).toStrictEqual({
    generatedAt, validFor:300000, articlesValidFor:300000, eventsValidFor:300000,
    articlesAvailable:true, articles:[article], eventHour:scenes.eventHour,
    events:[{title:'交通 · 列車',url:'https://tag.observe.tw/eve/12/',count:0,hours,articles:[article]}],
  })
})

it('略過不明日期、超時、重複、非公開網址與無效事件，保留缺值',()=>{
  const later = {...article,id:2,publishedAt:generatedAt,url:'https://example.org/latest'}
  const feed = newsFeed({...board,articles:[
    null,row,later,{...later,id:3},{...article,url:'https://news.example.org/elsewhere'},
    ...['javascript:alert(1)','https://hidden:pwd@example.com/a','https://localhost/','https://127.0.0.1/']
      .map(url=>({...row,id:4,url})),
    ...[{datePending:true},{publishedAt:'2026-01-01T12:00:01.000Z'},{publishedAt:'2025-12-31T12:00:00.000Z'},
      {publishedAt:'01/01/2026'}, {media:'n/o'}, {title:'  '}]
      .map(extra=>({...row,id:5,url:'https://news.example.org/article/5',...extra})),
  ]},{...scenes,events:[null,{...event,href:'//other.example.org/'},{...event,counts:null},event]},now)
  expect(feed.articles).toEqual([later,article])
  expect(feed.events).toHaveLength(1)
  expect(feed.events[0].count).toBeNull()
  expect(feed.events[0].hours).toEqual([])
})

it('同網址改稿只列一次，另址更新、聯播和同標題的不同事件各保留原文',()=>{
  const rewrite = {...article,id:2,title:'報導甲（更新）'}
  const followup = {...article,id:3,url:'https://news.example.org/article/3'}
  const syndicated = {...article,id:4,media:'second',mediaTitle:'乙報',url:'https://second.example.org/item'}
  const unrelated = {...article,id:5,url:'https://news.example.org/article/5'}
  const articles = [rewrite,article,followup,syndicated]
  const feed = newsFeed({...board,articles:[...articles,unrelated]},{...scenes,events:[
    {...event,counts:{day:17,hours},articles},
    {...event,href:'/eve/13/',major:['另一事件'],articles:[unrelated]},
  ]},now)
  expect(feed.articles.map(a=>a.url)).toEqual([article.url,followup.url,syndicated.url,unrelated.url])
  expect(feed.events).toMatchObject([
    {url:'https://tag.observe.tw/eve/12/',count:17,articles:[rewrite,followup,syndicated]},
    {url:'https://tag.observe.tw/eve/13/',articles:[unrelated]},
  ])
})

it('單一來源過期時保留其他區塊，兩者皆失效就拒絕回傳',()=>{
  const stale = '2026-01-01T11:55:00.000Z'
  expect(newsFeed({...board,generatedAt:stale},scenes,now)).toMatchObject({
    articlesAvailable:false,articles:[],eventHour:scenes.eventHour,
  })
  expect(newsFeed(board,{...scenes,eventHour:'2026-01-01T09:00:00.000Z'},now))
    .toMatchObject({articlesAvailable:true,events:[],eventHour:null})
  expect(()=>newsFeed(board,scenes,now+300000)).toThrow()
  expect(()=>newsFeed(undefined,{...scenes,generatedAt:stale},now)).toThrow()
})

it('共享固定端點的請求，快取不可延長有效期限，局部失敗後仍可更新',async()=>{
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const request = vi.fn(async(endpoint:URL,options:RequestInit)=>{
    expect(options.redirect).toBe('error')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    if (endpoint.pathname.endsWith('/scenes')) throw Error('unavailable')
    return Response.json(board)
  })
  vi.stubGlobal('fetch',request)
  const getNews = loadNews('https://example.org/')
  const [a,b] = await Promise.all([getNews(),getNews()])
  expect(a).toEqual(b)
  expect(a.eventHour).toBeNull()
  expect(request.mock.calls.map(([url])=>url.href)).toEqual([
    'https://example.org/api/v1/liveboard','https://example.org/api/v1/liveboard/scenes',
  ])
  vi.setSystemTime(now+59000)
  expect((await getNews()).validFor).toBe(241000)
  expect(request).toHaveBeenCalledTimes(2)
  vi.setSystemTime(now+60000)
  await getNews()
  expect(request).toHaveBeenCalledTimes(4)
  vi.setSystemTime(now+300000)
  await expect(getNews()).rejects.toThrow('unavailable')
})

it('快取的一項過期時，只隱藏過期的來源',async()=>{
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const request=vi.fn(async(endpoint:URL)=>Response.json(endpoint.pathname.endsWith('/scenes')
    ? {...scenes,generatedAt:new Date(now-295000).toISOString()} : board))
  vi.stubGlobal('fetch',request)
  const load=loadNews('https://example.org/')
  expect(await load()).toMatchObject({articlesValidFor:300000,eventsValidFor:5000,validFor:5000,generatedAt})
  vi.setSystemTime(now+6000)
  expect(await load()).toMatchObject({articles:[article],events:[],validFor:294000})
  expect(request).toHaveBeenCalledTimes(2)
})

it('共享上游讀取時各請求只附上自身等待時間，快取命中不重算延遲',async()=>{
  vi.useFakeTimers()
  vi.setSystemTime(now)
  vi.stubGlobal('fetch',vi.fn(async()=>{
    await new Promise(resolve=>setTimeout(resolve,1300))
    return Response.json({...board,generatedAt:new Date(now-297750).toISOString()})
  }))
  const load=loadNews('https://example.org/')
  const first=load()
  await vi.advanceTimersByTimeAsync(1000)
  const second=load()
  await vi.advanceTimersByTimeAsync(300)
  expect(await first).toMatchObject({waitMs:1300,articlesValidFor:950})
  expect(await second).toMatchObject({waitMs:300,articlesValidFor:950})
  expect(await load()).toMatchObject({waitMs:0,articlesValidFor:950})
})
