import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it, vi } from 'vitest'
import { distribution } from '../server/distribution.ts'
import { publication } from '../server/publication.ts'
import { submissions } from '../server/submissions.ts'
import { VERSION } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'

let db: DatabaseSync
const lastInstant = new Date('2026-01-31T23:59:59.999+08:00')
const closed = new Date('2026-02-01T00:00:00+08:00')
const period = observationPeriod(lastInstant)

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  vi.useFakeTimers({ now: closed })
  return () => {
    vi.useRealTimers()
    db.close()
  }
})

it('requires manual approval after Taiwan midnight and expires at day 90', () => {
  const admin = publication(db)
  vi.setSystemTime(lastInstant)
  expect(() => admin.approve(period)).toThrow()
  expect(() => admin.approve(observationPeriod(closed))).toThrow()
  expect(() => admin.approve('2026/01/01 – 2026/01/31')).toThrow()
  vi.setSystemTime(closed)
  expect(admin.windows()).toEqual([])
  admin.approve(period)
  vi.setSystemTime(new Date('2026-04-30T23:59:59.999+08:00'))
  expect(admin.windows()).toEqual([{
    period, version: VERSION, recruitment: '站內自願參與', updatedAt: closed.toISOString(),
    start: '2026-01-31T00:00:00+08:00', end: '2026-01-31T23:59:59+08:00',
  }])
  vi.setSystemTime(new Date('2026-05-01T00:00:00+08:00'))
  expect(admin.windows()).toEqual([])
  expect(() => admin.approve(period)).toThrow()
})

it('isolates approvals by period, version and recruitment and clears them on restore', () => {
  const admin = publication(db)
  const earlier = observationPeriod(new Date('2026-01-30T12:00:00+08:00'))
  admin.approve(period)
  admin.approve(earlier)
  expect(admin.windows().map(w => w.period)).toEqual([period, earlier])
  admin.invalidate(earlier)
  expect(admin.windows().map(w => w.period)).toEqual([period])
  db.exec("UPDATE community_approvals SET version='old'")
  expect(admin.windows()).toEqual([])
  admin.approve(period)
  db.exec("UPDATE community_approvals SET recruitment='other'")
  expect(admin.windows()).toEqual([])
  admin.approve(period)
  admin.pause()
  admin.clear()
  expect(admin.paused()).toBe(true)
  admin.resume()
  expect(admin.windows()).toEqual([])
})

it('can resume after a false alarm or re-review a concentrated wave after withdrawal', () => {
  const ballots = submissions(db, Buffer.alloc(32))
  const admin = publication(db)
  const reader = publication(db)
  vi.setSystemTime(lastInstant)
  for (let i = 0; i < 25; i++) {
    const entry = {
      action: 'submit', period, version: VERSION, revision: 0, receipt: i.toString(16).padStart(64, '0'),
      channel: 'social', consent: true, answers: { cna: [i < 10 ? 'blue' : 'green'] },
    }
    ballots.write(entry, true)
    ballots.write(entry, true)
  }
  vi.setSystemTime(closed)
  expect(distribution(ballots.entries(period))[0]).toMatchObject({ total: 25, sample: null })
  admin.approve(period)
  admin.pause()
  expect(reader.windows()).toEqual([])
  admin.resume()
  expect(reader.windows()).toHaveLength(1)

  admin.pause()
  ballots.write({ action: 'withdraw', period, version: VERSION, revision: 1, receipt: '0'.repeat(64) }, false)
  admin.invalidate(period)
  admin.resume()
  expect(reader.windows()).toEqual([])
  expect(distribution(ballots.entries(period))[0]).toMatchObject({ total: 24, counts: { blue: 9, green: 15 } })
  admin.approve(period)
  expect(reader.windows()).toHaveLength(1)
})
