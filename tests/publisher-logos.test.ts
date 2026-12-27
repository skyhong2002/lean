import { createHash, randomBytes } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { createApp } from '../server/app'

it('榜外來源只可透過新文易數核對過的圖示路徑讀取，不加入作答目錄', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex')
  const version = createHash('sha256').update(png).digest('hex').slice(0, 12)
  const entry = (media: string, tag = version) => ({
    media, title:media, last24h:1, icon:'https://tag.observe.tw/favicons/'+media+'.png?v='+tag,
  })
  const request = fetch
  const upstream = vi.fn(async (url: URL) => {
    if (url.pathname === '/api/v1/media-stats') return Response.json({
      generatedAt:new Date().toISOString(), totals:{last24h:5,publishingMedia24h:5},
      media:[entry('cna'),entry('off_list'),entry('wrong','000000000000'),entry('dup'),entry('dup'),
        {...entry('foreign'),icon:'https://other.example/favicons/foreign.png?v='+version}],
    })
    return new Response(png, {headers:{'Content-Type':'image/png'}})
  })
  vi.stubGlobal('fetch', upstream)
  const app = createApp({origin:'http://localhost',database:':memory:',key:randomBytes(32),mediaOrigin:'https://tag.example'})
  try {
    await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve))
    const address = app.server.address()
    if (!address || typeof address === 'string') throw Error()
    const base = 'http://127.0.0.1:'+address.port
    const catalog = await (await request(base+'/api/media/catalog')).json()
    expect(catalog.media.map((m:{id:string})=>m.id)).toEqual(['cna'])
    for (const path of ['off_list.png','off_list.png','cna.png?v='+version]) {
      const image = await request(base+'/media/'+path)
      expect(image.status).toBe(200)
      expect(Buffer.from(await image.arrayBuffer())).toEqual(png)
    }
    for (const path of ['foreign.png','wrong.png','dup.png','unlisted.png','unlisted.png?v='+version]) {
      expect((await request(base+'/media/'+path)).status).toBe(404)
    }
    expect(upstream.mock.calls.map(([url])=>url.href)).toEqual([
      'https://tag.example/api/v1/media-stats','https://tag.example/favicons/off_list.png',
      'https://tag.example/favicons/cna.png','https://tag.example/favicons/wrong.png',
    ])
  } finally {
    vi.unstubAllGlobals()
    await app.close()
  }
})

it('有影頭像須符合核對的頻道、YouTube ID、固定路徑和圖檔版本', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex')
  const revision = createHash('sha256').update(png).digest('hex')
  const youtubeId = 'UCIU8ha-NHmLjtUwU7dFiXUA'
  const url = '/media/channels/1635/'+revision+'.png'
  const channel = {id:1635, youtubeId, avatar:{revision,url}}
  const request = fetch
  let row = channel
  let bytes = png
  const upstream = vi.fn(async (target: URL) => {
    if (target.pathname==='/api/v1/channels') return Response.json({data:{rows:[row]}})
    return new Response(bytes,{headers:{'Content-Type':'image/png'}})
  })
  vi.stubGlobal('fetch',upstream)
  const now = Date.now()
  const clock = vi.spyOn(Date,'now').mockReturnValue(now)
  const app = createApp({origin:'http://localhost',database:':memory:',key:randomBytes(32),mediaOrigin:'https://tag.example'})
  try {
    await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve))
    const address = app.server.address()
    if (!address || typeof address==='string') throw Error()
    const get = (id='1635') => request('http://127.0.0.1:'+address.port+'/media/channels/'+id+'.png')
    expect((await get('99999999')).status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
    for (const response of await Promise.all([get(),get()])) {
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(Buffer.from(await response.arrayBuffer())).toEqual(png)
    }
    expect(upstream.mock.calls.map(([target])=>target.href)).toEqual([
      'https://youtube.observe.tw/api/v1/channels?q='+youtubeId+'&limit=1', 'https://youtube.observe.tw'+url,
    ])
    for (const invalid of [{...channel,id:39},{...channel,youtubeId:'different'},
        {...channel,avatar:{revision,url:'https://other.example'+url}}]) {
      clock.mockReturnValue(Date.now()+86_400_000)
      row = invalid
      expect((await get()).status).toBe(404)
    }
    expect(upstream).toHaveBeenCalledTimes(5)
    row = channel
    bytes = Buffer.concat([png,Buffer.from('changed')])
    clock.mockReturnValue(Date.now()+86_400_000)
    expect((await get()).status).toBe(404)
  } finally {
    clock.mockRestore()
    vi.unstubAllGlobals()
    await app.close()
  }
})

it('整表冷啟動限制並行查詢，重複的頻道請求共享同一份結果', async () => {
  const { channelAvatars } = await import('../server/media')
  const { rankedChannels } = await import('../src/insights/rankedChannels')
  const channels = Object.values(rankedChannels).flat()
  const png = Buffer.from('89504e470d0a1a0a', 'hex')
  const revision = createHash('sha256').update(png).digest('hex')
  let active = 0
  let peak = 0
  const upstream = vi.fn(async (url: URL) => {
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    if (url.pathname !== '/api/v1/channels') return new Response(png,{headers:{'Content-Type':'image/png'}})
    const { id, youtubeId } = channels.find(c => c.youtubeId === url.searchParams.get('q'))!
    const avatar = { revision, url:'/media/channels/'+id+'/'+revision+'.png' }
    return Response.json({data:{rows:[{id:Number(id),youtubeId,avatar}]}})
  })
  vi.stubGlobal('fetch',upstream)
  try {
    const get = channelAvatars()
    const results = await Promise.all([...channels,...channels].map(channel=>get(channel.id)))
    expect(peak).toBeLessThanOrEqual(4)
    expect(upstream).toHaveBeenCalledTimes(channels.length * 2)
    expect(results.every(result=>result?.equals(png))).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})
