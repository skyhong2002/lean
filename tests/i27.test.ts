import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it, vi } from 'vitest'
import { incidents } from '../server/incidents.ts'
import { observationPeriod } from '../src/model.ts'

let db: DatabaseSync
let log: ReturnType<typeof incidents>
const period = observationPeriod()
const report = { period, category: 'duplicate', estimated: 3 }

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  log = incidents(db)
  return () => { db.close(); vi.useRealTimers() }
})

it('retains the first finding when a manual correction closes the hold', () => {
  const { id } = log.file(report)
  expect(log.list()).toMatchObject([{ ...report, id, filedAt: expect.any(String), conclusion: null }])
  expect(log.blocked(period)).toBe(true)
  expect(log.blocked(observationPeriod(new Date(Date.now() - 86400_000)))).toBe(false)
  expect(() => log.review({ id, conclusion: 'corrected' })).toThrow()
  const reviewed = log.review({ id, conclusion: 'needs-correction' })
  expect(reviewed.reviewedAt).toEqual(expect.any(String))
  expect(log.blocked(period)).toBe(true)
  expect(() => log.review({ id, conclusion: 'no-action' })).toThrow()
  const closed = log.review({ id, conclusion: 'corrected' })
  expect(closed).toMatchObject({ ...reviewed, resolution: 'corrected', resolvedAt: expect.any(String) })
  expect(log.blocked(period)).toBe(false)
  expect(() => log.review({ id, conclusion: 'false-positive' })).toThrow()
  expect(incidents(db).list()).toEqual([closed])
})

it('keeps other holds open when shared-network or concentrated participation is cleared', () => {
  const first = log.file({ ...report, category: 'shared-network' })
  const second = log.file({ ...report, category: 'concentration' })
  const third = log.file({ ...report, category: 'multi-account' })
  log.review({ id: first.id, conclusion: 'false-positive' })
  log.review({ id: second.id, conclusion: 'no-action' })
  expect(log.blocked(period)).toBe(true)
  log.review({ id: third.id, conclusion: 'needs-correction' })
  log.review({ id: third.id, conclusion: 'false-positive' })
  expect(log.blocked(period)).toBe(false)
})

it('rejects identifiers, answers, unknown fields, invalid estimates and invalid reviews', () => {
  for (const extra of [
    { ip: '127.0.0.1' }, { answers: {} }, { category: 'blue' }, { period: 'invalid' },
    { estimated: -1 }, { estimated: 1.2 }, { estimated: '1' }, { estimated: Infinity },
  ]) expect(() => log.file({ ...report, ...extra })).toThrow()
  expect(log.list()).toEqual([])
  const { id } = log.file(report)
  for (const extra of [{ id: 0 }, { id: 999 }, { conclusion: 'fraud' }, { receipt: 'secret' }])
    expect(() => log.review({ id, conclusion: 'no-action', ...extra })).toThrow()
  expect(log.blocked(period)).toBe(true)
})

it('expires reports at the same Taiwan midnight as the wave without recycling IDs', () => {
  vi.useFakeTimers()
  const { id } = log.file(report)
  const midnight = new Date(period.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00')
  vi.setSystemTime(+midnight + 90 * 86400_000 - 1)
  expect(log.blocked(period)).toBe(true)
  vi.advanceTimersByTime(1)
  expect(log.blocked(period)).toBe(false)
  expect(log.list()).toEqual([])
  expect(() => log.file(report)).toThrow()
  expect(() => log.review({ id, conclusion: 'no-action' })).toThrow()
  log.cleanup()
  expect(db.prepare('SELECT * FROM incidents').all()).toEqual([])
  expect(log.file({ ...report, period: observationPeriod() }).id).not.toBe(id)
})
