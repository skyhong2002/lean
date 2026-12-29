import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../server/app.ts'
import { community, tierCommunity } from '../server/community.ts'
import { TIERS } from '../server/submissions.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
import { VERSION } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'

const key = randomBytes(32)
const receipt = () => randomBytes(32).toString('hex')
const day = 86_400_000
const today = Date.parse('2026-12-20T00:00:00+08:00')
const period = observationPeriod(new Date(today))
const submit = {
  action:'submit', period, version:TIERS, receipt:receipt(), revision:0, consent:true, answers:{cna:0},
}
const withdraw = {action:'withdraw', period, version:TIERS, receipt:submit.receipt, revision:1}
let db: DatabaseSync
beforeEach(() => {
  db = new DatabaseSync(':memory:')
  vi.useFakeTimers({toFake:['Date']}).setSystemTime(today)
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('accepts only consented ratings in range and never accepts stance selections as ratings', () => {
  const tiers = tierCommunity(db,key,true)
  const stance = community(db,key,true)
  expect(() => stance.write(submit)).toThrow()
  for (const patch of [
    {version:VERSION}, {channel:'unknown'}, {consent:false}, {consent:'true'}, {consent:undefined},
    {receipt:'bad'}, {answers:{}}, {answers:[]}, {answers:{missing:0}}, {answers:{cna:['blue']}},
    {answers:{cna:1.5}}, {answers:{cna:'0'}}, {answers:{cna:null}}, {answers:{cna:5}}, {answers:{cna:-1}},
  ]) expect(() => tiers.write({...submit,...patch})).toThrow()
  expect(tiers.read(period,'',null)).toMatchObject({current:null,windows:[],reports:[]})
  const answers = Object.fromEntries(ALL_MEDIA.map(({id},i) => [id,i%5]))
  expect(tiers.write({...submit,answers})).toEqual({ok:true,revision:1})
  expect(tiers.write({...submit,answers})).toEqual({ok:true,revision:1})
  expect(() => tiers.write(submit)).toThrow('狀態已變更')
  expect(tiers.write({...submit,revision:1})).toEqual({ok:true,revision:2})
  expect(tiers.read(period,submit.receipt,null).current).toEqual({answers:{cna:0},revision:2})
  expect(stance.read(period,submit.receipt,period).current).toBeNull()
})

it('requires a completed collection day, protected cells and independent approval of each survey', () => {
  const tiers = tierCommunity(db,key,true)
  const stance = community(db,key,true)
  for (let i=0; i<25; i++) {
    const token = i ? receipt() : submit.receipt
    const answers = {cna:Math.floor(i/5), udn:i<4?1:2, pts:4, ...(i<19 ? {setn:i%2} : {})}
    tiers.write({...submit,receipt:token,answers})
    stance.write({...submit,receipt:token,version:VERSION,channel:'direct',answers:{cna:[i%2?'blue':'green']}})
  }
  expect(() => tiers.manage('approve',{period})).toThrow('尚未結束')
  vi.setSystemTime(today+day)
  stance.manage('approve',{period})
  expect(tiers.read(period,'',null)).toMatchObject({windows:[],reports:[]})
  tiers.manage('file',{period,category:'duplicate',estimated:1})
  expect(() => tiers.manage('approve',{period})).toThrow('覆核')
  tiers.manage('review',{id:1,conclusion:'false-positive'})
  tiers.manage('approve',{period})
  expect(tiers.read(period,'',null)).toMatchObject({
    windows:[{period,version:TIERS}],reports:[{id:'cna',total:25,counts:[5,5,5,5,5]}],
  })
  expect(tiers.read(period,'',observationPeriod()).reports).toEqual([])
  tiers.manage('pause',{})
  expect(tiers.read(period,'',null)).toMatchObject({paused:true,reports:[],windows:[]})
  tiers.manage('resume',{})
  const closed = tierCommunity(db,key,false)
  expect(closed.read(period,'',period).reports).toHaveLength(1)
  expect(closed.write(withdraw)).toEqual({ok:true,revision:2})
  expect(closed.write(withdraw)).toEqual({ok:true,revision:2})
  expect(tiers.read(period,submit.receipt,null)).toMatchObject({withdrawn:true,current:null,windows:[],reports:[]})
  expect(stance.read(period,submit.receipt,period)).toMatchObject({
    current:{revision:1},reports:[{id:'cna',total:25}],windows:[{period,version:VERSION}],
  })
})

it('suppresses sparse ratings, protects withdrawals against differencing and expires at Taiwan midnight', () => {
  const tiers = tierCommunity(db,key,true)
  for (let i=0; i<25; i++) {
    tiers.write({...submit,receipt:i ? receipt() : submit.receipt,answers:{cna:i<10?0:4}})
  }
  vi.setSystemTime(today+day)
  const second = observationPeriod()
  for (let i=0; i<20; i++) {
    tiers.write({...submit,period:second,receipt:receipt(),answers:{cna:i<4?0:4}})
  }
  vi.setSystemTime(today+2*day)
  expect(() => tiers.manage('approve',{period:second})).toThrow('門檻')
  tiers.manage('approve',{period})
  tiers.write(withdraw)
  expect(() => tiers.manage('approve',{period})).toThrow('差分')
  vi.setSystemTime(today+90*day)
  expect(tiers.read(period,submit.receipt,null)).toMatchObject({current:null,windows:[],reports:[]})
  tiers.cleanup()
  expect(db.prepare('SELECT DISTINCT period FROM submissions').all()).toEqual([{period:second}])
})

it('serves only receipt status to callers, checks the full catalog and keeps withdrawals available during throttling', async () => {
  const origin = 'https://lean.example'
  const request = fetch
  const upstream = vi.fn(async () => Response.json({
    generatedAt:new Date().toISOString(), totals:{last24h:5,publishingMedia24h:1},
    media:[{media:'musou',title:'沃草',last24h:5}],
  }))
  vi.stubGlobal('fetch',upstream)
  const app = createApp({key,origin,database:':memory:',tiers:true,mediaOrigin:'https://tag.example'})
  try {
    await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve))
    const address = app.server.address()
    if (!address || typeof address === 'string') throw Error()
    const url = 'http://127.0.0.1:'+address.port+'/api/tiers?'+new URLSearchParams({period})
    const post = (body:object,site = origin) => request(url,{
      method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify(body),
    })
    const read = async (token:string) => (await request(url,{headers:{'x-lean-receipt':token}})).json()
    const batch = {...submit,answers:{musou:0}}
    expect((await post(batch,'https://other.example')).status).toBe(403)
    expect((await post(submit)).status).toBe(400)
    expect(await (await post(batch)).json()).toEqual({ok:true,revision:1})
    expect(await read(receipt())).toEqual({period,view:null,active:true,paused:false,windows:[],reports:[],current:null})
    expect(await read(submit.receipt)).toEqual({period,view:null,active:true,paused:false,windows:[],reports:[],current:{revision:1}})
    for (let i=0; i<58; i++) expect((await post(batch)).status).toBe(200)
    expect((await post(batch)).status).toBe(429)
    expect(await (await post(withdraw)).json()).toEqual({ok:true,revision:2})
    expect(await read(submit.receipt)).toMatchObject({current:null,withdrawn:true})
    expect(upstream).toHaveBeenCalledTimes(1)
  } finally {
    await app.close()
  }
})
