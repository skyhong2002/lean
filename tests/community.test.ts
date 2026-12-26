import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { it,expect,vi } from 'vitest'
import { observationPeriod } from '../src/model.ts'
import { VERSION } from '../src/community/types.ts'
import { community } from '../server/community.ts'

it('keeps a published period offline after withdrawal even if counts still exceed thresholds',()=>{
  const db = new DatabaseSync(':memory:')
  vi.useFakeTimers()
  try {
    const period = observationPeriod()
    const group = community(db,randomBytes(32),true)
    const first = randomBytes(32).toString('hex')
    for (let n=0;n<25;n++) {
      group.write({action:'submit',consent:true,channel:'direct',period,version:VERSION,revision:0,
        receipt:n===0 ? first : randomBytes(32).toString('hex'),answers:{cna:[n<10?'blue':'green']}})
    }
    expect(()=>group.manage('approve',{period})).toThrow('尚未結束')
    vi.setSystemTime(Date.now()+86400_000)
    group.manage('approve',{period})
    expect(group.read(period,'',period).reports[0].total).toEqual(25)
    group.write({period,version:VERSION,receipt:first,revision:1,action:'withdraw'})
    expect(group.read(period,'',period)).toMatchObject({reports:[],windows:[]})
    expect(()=>group.manage('approve',{period})).toThrow('差分')
  } finally {vi.useRealTimers(); db.close()}
})
