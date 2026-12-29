import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it, vi } from 'vitest'
import { community, scaleCommunity, tierCommunity } from '../server/community.ts'
import { SCALE, TIERS } from '../server/submissions.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
import { VERSION } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'

const key = randomBytes(32)
const receipt = () => randomBytes(32).toString('hex')
const day = 86_400_000
const today = Date.parse('2026-12-20T00:00:00+08:00')
const period = observationPeriod(new Date(today))
const submit = {
  action:'submit', period, version:SCALE, receipt:receipt(), revision:0, consent:true, answers:{musou:0},
}
const withdraw = {action:'withdraw', period, version:SCALE, receipt:submit.receipt, revision:1}
let db: DatabaseSync

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  vi.useFakeTimers({toFake:['Date']}).setSystemTime(today)
  return () => { db.close(); vi.useRealTimers(); vi.unstubAllGlobals() }
})

it('requires consent and numeric scale points, omitting skips and other survey fields', () => {
  const scale = scaleCommunity(db,key,true)
  expect(() => scaleCommunity(db,key,false).write(submit)).toThrow('未開放')
  expect(() => tierCommunity(db,key,true).write(submit)).toThrow()
  expect(() => community(db,key,true).write(submit)).toThrow()
  for (const patch of [
    {version:VERSION}, {version:TIERS}, {channel:'direct'}, {consent:false}, {consent:'true'}, {consent:undefined},
    {receipt:'bad'}, {answers:{}}, {answers:{missing:0}}, {answers:{cna:'skip'}}, {answers:{cna:['blue']}},
    {answers:{cna:1.5}}, {answers:{cna:'0'}}, {answers:{cna:null}}, {answers:{cna:5}}, {answers:{cna:-1}},
  ]) expect(() => scale.write({...submit,...patch})).toThrow()
  const answers = Object.fromEntries(ALL_MEDIA.map(({id},i) => [id,i%5]))
  expect(scale.write({...submit,answers})).toEqual({ok:true,revision:1})
  expect(scale.retry({...submit,answers})).toEqual({ok:true,revision:1})
  expect(() => scale.write(submit)).toThrow('狀態已變更')
  expect(scale.write({...submit,revision:1})).toEqual({ok:true,revision:2})
  expect(scale.read(period,submit.receipt,null).current).toEqual({answers:submit.answers,revision:2})
  expect(() => scale.write(withdraw)).toThrow('狀態已變更')
})

it('separates scale review, publication, withdrawal and expiry from both existing ballots', () => {
  const scale = scaleCommunity(db,key,true)
  const tiers = tierCommunity(db,key,true)
  const media = community(db,key,true)
  for (let i=0; i<30; i++) {
    const row = {...submit, receipt:i ? receipt() : submit.receipt}
    scale.write({...row, answers:{musou:i%5, cna:i<4 ? 0 : 4, ...(i<19 && {udn:i%2})}})
    tiers.write({...row, version:TIERS, answers:{musou:i%2}})
    media.write({...row, version:VERSION, channel:'direct', answers:{cna:[i%2?'blue':'green']}})
  }
  expect(() => scale.manage('approve',{period})).toThrow('尚未結束')
  vi.setSystemTime(today+day)
  scale.manage('file',{period,category:'duplicate',estimated:1})
  tiers.manage('approve',{period})
  media.manage('approve',{period})
  expect(scale.read(period,'',null)).toMatchObject({closed:true,windows:[],reports:[]})
  expect(() => scale.manage('approve',{period})).toThrow('覆核')
  scale.manage('review',{id:1,conclusion:'false-positive'})
  scale.manage('approve',{period})
  expect(scale.read(period,'',null)).toMatchObject({
    period, view:period, windows:[{period,version:SCALE}], reports:[{id:'musou',total:30,counts:[6,6,6,6,6]}],
  })
  scale.manage('pause',{})
  expect(scale.read(period,'',null)).toMatchObject({paused:true,windows:[],reports:[]})
  expect(tiers.read(period,'',null).paused).toBe(false)
  scale.manage('resume',{})
  const closed = scaleCommunity(db,key,false)
  expect(closed.write(withdraw)).toEqual({ok:true,revision:2})
  expect(closed.write(withdraw)).toEqual({ok:true,revision:2})
  expect(scale.read(period,submit.receipt,null)).toMatchObject({withdrawn:true,current:null,windows:[],reports:[]})
  expect(() => scale.manage('approve',{period})).toThrow('差分')
  expect(tiers.read(period,submit.receipt,null)).toMatchObject({
    current:{revision:1}, windows:[{version:TIERS}], reports:[{id:'musou',total:30,counts:[15,15,0,0,0]}],
  })
  expect(media.read(period,submit.receipt,period)).toMatchObject({
    current:{revision:1}, windows:[{version:VERSION}], reports:[{id:'cna',total:30}],
  })
  vi.setSystemTime(today+90*day-1)
  scale.cleanup()
  expect(scale.manage('status',{})).toMatchObject({periods:[period],incidents:[{period}]})
  vi.setSystemTime(today+90*day)
  scale.cleanup()
  expect(db.prepare('SELECT * FROM scale_incidents').all()).toEqual([])
  expect(db.prepare('SELECT DISTINCT version FROM submissions ORDER BY version').all()).toEqual([{version:VERSION},{version:TIERS}])
})
