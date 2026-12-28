import { expect, it } from 'vitest'
import { directory } from '../server/media'
import { matchSources } from '../server/roster'
import { rankedChannels } from '../src/insights/rankedChannels'
import { ALL_MEDIA } from '../src/catalog'

const generatedAt = '2026-12-27T00:00:00Z'
const now = Date.parse(generatedAt)
const totals = {last24h:1234,publishingMedia24h:120}
const ranking = {month:'202611',fetchedAt:generatedAt,sites:Object.keys(rankedChannels).map((domain,i)=>({
  rank:i+1,domain,name:domain,taiwanVisits:30-i,taiwanBasis:'measured',
}))}
const media = ALL_MEDIA.map(({id,name,url},i)=>{
  const domain = new URL(url).hostname.replace(/^www\./,'')
  const publisher = ['ltn','ebc','tvbs'].includes(id) ? domain.slice(5) : domain
  return {media:id,title:name,tagDomains:[publisher],sourceKind:'publisher',camp:'ignore',icon:'',last24h:i}
})
it('以網站雷達名次對照即時品牌，同集團不遞補、同品牌多頻道不重複作答',()=>{
  const feed = directory({generatedAt,totals,media},now,ranking)
  expect(feed.media.map(m=>m.id)).toEqual(['yahoo','setn','udn','ettoday','ltn','nownews','tvbs','chinatimes','mirror','storm',
    'ebc','today_line_me','cna','nextapple','ftv','worldjournal','ctitv','ftnn','newtalk','mirrordaily','taisounds','pts',
    'ctwant','upmedia','tnl','mnews','rti','cts','epochtimes','yam'])
  expect(JSON.stringify(feed)).not.toContain('ignore')
  const channels = feed.ranking!.sites.flatMap(site=>site.channels)
  expect(feed.ranking!.sites.find(site=>site.tagId==='cts')!.channels).toContainEqual({
    id:'3638',youtubeId:'UCsU_H346bJEF5hS6zszYTMw',title:'華視新聞高峰會',
  })
  expect(new Set(channels.map(c=>c.id)).size).toBe(channels.length)
  expect(new Set(channels.map(c=>c.youtubeId)).size).toBe(channels.length)
  expect(channels.every(c=>/^UC[\w-]{22}$/.test(c.youtubeId) && /^\d+$/.test(c.id))).toBe(true)
  const next = matchSources({...ranking,fetchedAt:'later'},[...media].reverse())
  expect(next.version).toBe(feed.ranking!.version)
  expect(matchSources({...ranking,month:'202612'},media).version).not.toBe(next.version)
})

it('保留缺口，拒絕重複或不相干的來源，抓取中斷不顯示為零篇',()=>{
  const rows = media.map(row=>row.media==='udn' ? {...row,tagDomains:['money.udn.com']} :
    row.media==='yam' ? {...row,status:'failing',last24h:0} : row)
  rows.push(rows.find(row=>row.media==='cna')!)
  const feed = directory({generatedAt,totals,media:rows},now,ranking)
  expect(feed.media).toHaveLength(28)
  expect(feed.ranking!.sites).toHaveLength(30)
  expect(feed.ranking!.sites.filter(s=>!s.tagId).map(s=>s.domain)).toEqual(['udn.com','cna.com.tw'])
  expect(feed.media.at(-1)).toMatchObject({id:'yam',last24h:null})
  expect(feed.media.find(m=>m.id==='ltn')).toBeDefined()
  expect(matchSources(ranking,rows).version).not.toBe(matchSources(ranking,media).version)
})

it.each(['offline','delisted'])('withdrawal wins while a submission waits on the ranking feed (%s)',async(mode)=>{
  const {createApp} = await import('../server/app')
  const {observationPeriod} = await import('../src/model')
  const {VERSION} = await import('../src/community/types')
  const {vi} = await import('vitest')
  const {randomBytes} = await import('node:crypto')
  const origin = 'http://localhost'
  const request = fetch
  const upstream = vi.fn(async(url:URL)=> url.hostname==='site.observe.tw'
    ? Response.json({...ranking,topic:'新聞',exclude:['非台灣'],source:null,sites:ranking.sites.map(row=>({...row,topics:['新聞']}))})
    : Response.json({media,totals,generatedAt:new Date().toISOString()}))
  vi.stubGlobal('fetch',upstream)
  const app = createApp({origin,key:randomBytes(32),database:':memory:',community:true,mediaOrigin:'https://tag.example.org'})
  try {
    await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve))
    const address=app.server.address()
    if (!address || typeof address==='string') throw Error()
    const url='http://127.0.0.1:'+address.port+'/api/community'
    const base={period:observationPeriod(),receipt:randomBytes(32).toString('hex'),version:VERSION}
    const submit={...base,action:'submit',channel:'direct',consent:true,revision:0}
    const post=(body:object)=>request(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
    expect((await post({...submit,answers:{musou:['skip']}})).status).toBe(400)
    expect((await post({...submit,answers:{setn:['blue']}})).status).toBe(200)
    const full=await request(url.replace('/community','/media/catalog'))
    expect(full.status).toBe(200)
    expect((await full.json()).media).toHaveLength(ALL_MEDIA.length)
    upstream.mockRejectedValue(Error('offline'))
    const future=Date.now()+10000
    vi.spyOn(Date,'now').mockReturnValue(future)
    expect((await post({...submit,answers:{setn:['blue']}})).status).toBe(200)
    expect((await post({...submit,answers:{setn:['green']}})).status).toBe(409)
    expect(upstream).toHaveBeenCalledTimes(2)
    let release!: (response:Response)=>void
    const delayed = new Promise<Response>(resolve=>{ release=resolve })
    upstream.mockImplementationOnce(()=>delayed)
    const pending=post({...submit,revision:1,answers:{setn:['green']}})
    try {
      await vi.waitFor(()=>expect(upstream).toHaveBeenCalledTimes(3))
      expect((await post({...base,revision:1,action:'withdraw'})).status).toBe(200)
    } finally {
      release(mode==='offline' ? new Response(null,{status:503}) :
        Response.json({media:media.filter(m=>m.media!=='setn'),totals,generatedAt:new Date(future).toISOString()}))
    }
    expect((await pending).status).toBe(409)
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    await app.close()
  }
})

it('四家媒體的影音參考使用正確識別碼，YouTube 直連不計入有影', async () => {
  const {playChannels} = await import('../server/roster')
  const roster = matchSources(ranking,media)
  const channels = playChannels(roster.sites.map(s=>s.tagId!))
  for(const [id,yt,tracked] of [
    ['yahoo','UCxZfa0CeFxtTw3ukM8B-75w','269'],
    ['today_line_me','UCmMnzrvnsSnv-0u9M1Rxiqw','515'],
    ['worldjournal','UCkohPTwjkan3z7_cPylpTKg',null],
    ['yam','UC_2dHXoVBGjPNXrVv6LxT8A',null],
  ] as const) {
    const site=roster.sites.find(s=>s.tagId===id)!
    expect(channels[id].map(c=>c.youtubeId)).toEqual([yt])
    if (tracked) expect(site.channels).toMatchObject([{id:tracked,youtubeId:yt}])
    else {
      expect(site.channels).toEqual([])
      expect(site.directChannel?.youtubeId).toBe(yt)
    }
  }
  expect(Object.values(channels).filter(row=>row.length)).toHaveLength(30)
  expect(playChannels([])).toEqual({})
})
