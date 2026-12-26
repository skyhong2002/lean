import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { backup, DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it, vi } from 'vitest'
import { SubmissionError, submissions } from '../server/submissions.ts'
import { VERSION } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'

const start = Date.parse('2026-09-01T00:00:00+08:00')
const period = observationPeriod(new Date(start))
const receipt = randomBytes(32).toString('hex')
const other = randomBytes(32).toString('hex')
const key = randomBytes(32)
const submit = {
  action: 'submit', version: VERSION, period, receipt, revision: 0,
  consent: true, channel: 'direct', answers: { cna: ['blue','white'], pts: ['skip'] },
}
const edit = { ...submit, revision: 1, answers: { cna: ['unsure'] } }
const withdraw = { action: 'withdraw', version: VERSION, period, receipt, revision: 1 }
let db: DatabaseSync
let store: ReturnType<typeof submissions>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(start)
  db = new DatabaseSync(':memory:')
  store = submissions(db, key)
  return () => { db.close(); vi.useRealTimers() }
})

it('requires explicit consent, a valid wave and only the permitted structured fields', () => {
  expect(() => store.write(submit, false)).toThrow(SubmissionError)
  for (const patch of [
    { consent: false }, { consent: 'true' }, { consent: undefined }, { channel: 'https://example.org/' },
    { user: 'me' }, { version: 'other' }, { receipt: 'A'.repeat(64) }, { receipt: '123' },
    { answers: {} }, { answers: { cna: ['skip','red'] } }, { answers: { unknown: ['green'] } },
    { revision: '0' }, { revision: -1 }, { revision: 2 }, { action: 'unknown' },
    { period: observationPeriod(new Date(start + 86400_000)) }, { period: '2026/08/04 – 2026/09/01' },
  ]) expect(() => store.write({ ...submit, ...patch }, true)).toThrow(SubmissionError)
  expect(store.periods()).toEqual([])
})

it('accepts exact retries once and replaces the entry only with the latest revision and receipt', () => {
  expect(store.write(submit, true)).toEqual({ ok: true, revision: 1 })
  const initial = store.entries(period)
  vi.setSystemTime(start + 1000)
  expect(store.write(submit, true)).toEqual({ ok: true, revision: 1 })
  expect(store.entries(period)).toEqual(initial)
  expect(store.get(period, other)).toBeNull()
  for (const body of [{ ...edit, receipt: other }, { ...withdraw, receipt: other },
    { ...submit, channel: 'unknown' }, { ...edit, revision: 0 }, { ...withdraw, answers: submit.answers }])
    expect(() => store.write(body, true)).toThrow(SubmissionError)
  expect(store.write(edit, true)).toEqual({ ok: true, revision: 2 })
  expect(store.write(edit, true)).toEqual({ ok: true, revision: 2 })
  expect(() => store.write(submit, true)).toThrow(SubmissionError)
  expect(() => store.write(withdraw, true)).toThrow(SubmissionError)
  const current = { revision: 2, channel: 'direct', answers: edit.answers }
  expect(store.get(period, receipt)).toEqual(current)
  expect(store.entries(period)).toEqual([{ ...current, period, submittedAt: new Date().toISOString() }])
})

it('binds encrypted answers to the receipt digest and revision', () => {
  store.write(submit, true)
  const row = db.prepare('SELECT * FROM submissions').get()!
  expect(row.hash).not.toBe(receipt)
  expect(Buffer.from(row.payload as Uint8Array).toString()).not.toContain('white')
  store.write(edit, true)
  db.prepare('UPDATE submissions SET payload=?').run(row.payload)
  expect(() => store.entries(period)).toThrow()
})

it('keeps waves separate and allows earlier withdrawals during a collection pause', () => {
  store.write(submit, true)
  vi.setSystemTime(start + 86400_000)
  const today = observationPeriod()
  expect(() => store.write(edit, true)).toThrow(SubmissionError)
  expect(store.get(today, receipt)).toBeNull()
  store.write({ ...submit, period: today }, true)
  expect(store.periods()).toEqual([today, period])
  expect(store.write(withdraw, false)).toEqual({ ok: true, revision: 2 })
  expect(store.write(withdraw, false)).toEqual({ ok: true, revision: 2 })
  expect(store.entries(period)).toEqual([])
  expect(store.periods()).toEqual([today])
  expect(store.entries(today)).toHaveLength(1)
})

it('distinguishes a stale backup from one containing the withdrawal tombstone', async () => {
  store.write(submit, true)
  const dir = mkdtempSync('tests/i19-backup-')
  try {
    await backup(db, dir + '/before.sqlite')
    store.write(withdraw, true)
    expect(db.prepare('SELECT payload FROM submissions').get()?.payload).toBeNull()
    await backup(db, dir + '/after.sqlite')

    // An old backup alone cannot know about the withdrawal. Replay it offline.
    const stale = new DatabaseSync(dir + '/before.sqlite')
    try {
      const restored = submissions(stale, key)
      expect(restored.entries(period)).toMatchObject([{ revision: 1, answers: submit.answers }])
      expect(restored.write(withdraw, false)).toEqual({ ok: true, revision: 2 })
      expect(restored.entries(period)).toEqual([])
      expect(restored.get(period, receipt)).toBe('withdrawn')
    } finally { stale.close() }

    const copy = new DatabaseSync(dir + '/after.sqlite')
    try {
      const restored = submissions(copy, key)
      expect(restored.get(period, receipt)).toBe('withdrawn')
      expect(restored.get(period, other)).toBeNull()
      expect(restored.write(withdraw, false)).toEqual({ ok: true, revision: 2 })
      for (const body of [submit, edit, { ...submit, revision: 2 }])
        expect(() => restored.write(body, true)).toThrow(SubmissionError)
      expect(restored.entries(period)).toEqual([])
      expect(restored.periods()).toEqual([])
    } finally { copy.close() }
  } finally { rmSync(dir, { recursive: true }) }
})

it('hides expired entries at Taiwan midnight and purges tombstones too', () => {
  vi.setSystemTime(start + 86399_999)
  store.write(submit, true)
  store.write({ ...submit, receipt: other }, true)
  store.write(withdraw, true)
  vi.setSystemTime(start + 90 * 86400_000 - 1)
  store.cleanup()
  expect(store.periods()).toEqual([period])
  vi.setSystemTime(start + 90 * 86400_000)
  expect(store.get(period, other)).toBeNull()
  expect(store.entries(period)).toEqual([])
  expect(store.periods()).toEqual([])
  store.cleanup()
  expect(db.prepare('SELECT * FROM submissions').all()).toEqual([])
})
