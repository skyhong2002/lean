import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it } from 'vitest'
import { community } from '../server/community.ts'
import { publication } from '../server/publication.ts'
import { VERSION } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'

let db: DatabaseSync
beforeEach(() => {
  db = new DatabaseSync(':memory:')
  return () => db.close()
})

it('hides approved periods across reconnects and keeps an incident on hold after resume', () => {
  const period = observationPeriod(new Date(Date.now() - 86400_000))
  const key = randomBytes(32)
  const admin = community(db, key, false)
  const reconnect = () => community(db, key, false).read(period, '', period)
  // Seed only the prior approval metadata to exercise visibility without generating statistics.
  publication(db).approve(period)
  expect(reconnect().windows).toMatchObject([{ period }])
  admin.manage('pause', {})
  expect(admin.manage('status', {})).toMatchObject({ paused: true, windows: [] })
  expect(reconnect()).toMatchObject({ paused: true, windows: [], reports: [] })
  admin.manage('resume', {})
  expect(reconnect()).toMatchObject({ paused: false, windows: [{ period }] })

  admin.manage('pause', {})
  admin.manage('file', { period, category: 'duplicate', estimated: 0 })
  admin.manage('resume', {})
  expect(admin.manage('status', {})).toMatchObject({ paused: false, windows: [], incidents: [{ period }] })
  expect(reconnect()).toEqual({ active: false, paused: false, windows: [], reports: [], current: null })
  expect(() => admin.manage('approve', { period })).toThrow('仍有未完成的覆核')
})

it('keeps retries private during a pause and accepts withdrawal after collection stops', () => {
  const key = randomBytes(32)
  const group = community(db, key, true)
  const period = observationPeriod()
  const identity = { period, receipt: randomBytes(32).toString('hex'), version: VERSION }
  const submit = {
    ...identity, action: 'submit', revision: 0, consent: true, channel: 'unknown', answers: { cna: ['skip'] },
  }
  const yesterday = observationPeriod(new Date(Date.now() - 86400_000))
  expect(() => group.write({ ...submit, period: yesterday })).toThrow('本期未開放提交')
  group.manage('pause', {})
  group.write(submit)
  expect(group.write(submit)).toEqual({ ok: true, revision: 1 })
  expect(group.read(period, '', period)).toEqual({ active: true, paused: true, current: null, windows: [], reports: [] })
  const closed = community(db, key, false)
  expect(closed.read(period, identity.receipt, period)).toMatchObject({
    active: false, paused: true, current: { revision: 1, answers: submit.answers },
  })
  expect(() => closed.write(submit)).toThrow('本期未開放提交')
  const withdraw = { ...identity, action: 'withdraw', revision: 1 }
  closed.write(withdraw)
  expect(closed.write(withdraw)).toEqual({ ok: true, revision: 2 })
  group.manage('resume', {})
  expect(() => group.write(submit)).toThrow('提交狀態已變更')
  expect(group.read(period, identity.receipt, period).current).toBeNull()
  expect(group.manage('status', {})).toEqual({ paused: false, periods: [], windows: [], incidents: [] })
})
