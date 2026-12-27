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
