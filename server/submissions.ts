import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { CHANNELS, VERSION, type Entry } from '../src/community/types.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
import { observationPeriod } from '../src/model.ts'
import { digest, open, seal, validDraft } from './privacy.ts'

export class SubmissionError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export function validatePeriod(period: unknown): asserts period is string {
  if (typeof period === 'string' && /^\d{4}\/\d\d\/\d\d – \d{4}\/\d\d\/\d\d$/.test(period)) {
    const end = new Date(period.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00')
    if (+end <= Date.now() && observationPeriod(end) === period) return
  }
  throw new SubmissionError(400, '觀察期間無效。')
}

// All windows span 28 days, so the canonical period strings sort by end date too.
export const cutoff = () => observationPeriod(new Date(Date.now() - 90 * 86400_000))

export const TIERS = 'tiers-v1'
export const SCALE = 'scale-v1'
export type TierEntry = Omit<Entry, 'answers' | 'channel'> & { answers: Record<string, number>; channel?: never }
export type Ballots = { [VERSION]: Entry; [TIERS]: TierEntry; [SCALE]: TierEntry }
export type Survey = keyof Ballots

// Keep existing SQLite names and isolate each survey's review and release history.
export const surveyTables = {
  [VERSION]: { incidents:'incidents', publication:'community', releases:'released_waves' },
  [TIERS]: { incidents:'tier_incidents', publication:'tier', releases:'tier_released_waves' },
  [SCALE]: { incidents:'scale_incidents', publication:'scale', releases:'scale_released_waves' },
} as const

function validFivePoint(answers: unknown) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false
  const rows = Object.entries(answers)
  return rows.length > 0 && rows.every(([id, rank]) =>
    ALL_MEDIA.some(item => item.id === id) && Number.isInteger(rank) && rank >= 0 && rank <= 4)
}

function receiptHash(version: Survey, period: string, receipt: unknown) {
  if (typeof receipt !== 'string' || !/^[a-f0-9]{64}$/.test(receipt))
    throw new SubmissionError(400, '管理憑證格式錯誤。')
  return digest(version + ':' + period + ':' + receipt)
}

export function submissions(db: DatabaseSync, key: Buffer) {
  return ballotStore(db, key, VERSION)
}

// Use only the server-selected version for lookups, receipt digests and payload binding.
export function ballotStore<S extends Survey>(db: DatabaseSync, key: Buffer, survey: S) {
  db.exec(`CREATE TABLE IF NOT EXISTS submissions (
    period TEXT NOT NULL, version TEXT NOT NULL, hash TEXT NOT NULL,
    revision INTEGER NOT NULL, payload BLOB, PRIMARY KEY(period, version, hash)
  ) WITHOUT ROWID`)
  const find = db.prepare('SELECT hash,revision,payload FROM submissions WHERE period=? AND version=? AND hash=?')
  const binding = (period: string, hash: string, revision: number) =>
    ['community', survey, period, hash, revision].join(':')

  function entry(period: string, row: Record<string, SQLOutputValue>): Ballots[S] {
    const revision = Number(row.revision)
    const data = open(key, binding(period, String(row.hash), revision), row.payload as Uint8Array)
    return { period, revision, ...data }
  }

  function get(period: string, receipt: string) {
    validatePeriod(period)
    const hash = receiptHash(survey, period, receipt)
    if (period <= cutoff()) return null
    const row = find.get(period, survey, hash)
    if (!row) return null
    if (!row.payload) return 'withdrawn'
    const { period: _, submittedAt: __, ...submission } = entry(period, row)
    return submission
  }

  function prepare(body: Record<string, unknown>, enabled: boolean) {
    const { action, period, receipt, revision, version, answers, channel, consent } = body
    validatePeriod(period)
    const hash = receiptHash(survey, period, receipt)
    const fields = ['action','period','receipt','revision','version']
    if (action === 'submit') {
      fields.push('answers','consent')
      if (survey === VERSION) fields.push('channel')
    }
    if (version !== survey || (action !== 'submit' && action !== 'withdraw') ||
      typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 ||
      Object.keys(body).some(k => !fields.includes(k)))
      throw new SubmissionError(400, '提交格式或題目版本無效。')
    if (period <= cutoff()) throw new SubmissionError(410, '已超過保存期限。')
    if (action === 'submit') {
      if (!enabled || period !== observationPeriod()) throw new SubmissionError(403, '本期未開放提交。')
      const valid = survey === VERSION ? CHANNELS.some(c => c === channel) && validDraft(period, answers)
        : validFivePoint(answers)
      if (consent !== true || !valid)
        throw new SubmissionError(400, '請確認作答內容、來源及提交同意。')
    }

    const row = find.get(period, survey, hash)
    const current = Number(row?.revision ?? 0)
    const conflict = new SubmissionError(409, '提交狀態已變更，請重新確認。')
    // A lost response can be retried only if the exact change already succeeded.
    if (row && revision === current - 1) {
      if (action === 'withdraw' && !row.payload) return { ok: true as const, revision: current }
      if (action === 'submit' && row.payload) {
        const previous = entry(period, row)
        if (channel === previous.channel && isDeepStrictEqual(answers, previous.answers))
          return { ok: true as const, revision: current }
      }
    }
    if (revision !== current || (row && !row.payload) || (!row && action === 'withdraw')) throw conflict

    return { ok:false as const, action, period, hash, current, row }
  }

  function write(body: Record<string, unknown>, enabled: boolean) {
    const prepared = prepare(body,enabled)
    if (prepared.ok) return prepared
    const { action, period, hash, current, row } = prepared
    const { answers, channel } = body
    // A null payload retires the receipt until expiry, blocking delayed resubmissions.
    const next = current + 1
    const payload = action === 'submit' ?
      seal(key, binding(period, hash, next), { answers, channel, submittedAt: new Date().toISOString() }) : null
    const result = row
      ? db.prepare('UPDATE submissions SET revision=?,payload=? WHERE period=? AND version=? AND hash=? AND revision=?')
        .run(next, payload, period, survey, hash, current)
      : db.prepare('INSERT INTO submissions VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(period, survey, hash, next, payload)
    if (!result.changes) throw new SubmissionError(409, '提交狀態已變更，請重新確認。')
    return { ok: true as const, revision: next }
  }

  function entries(period: string): Ballots[S][] {
    validatePeriod(period)
    if (period <= cutoff()) return []
    return db.prepare('SELECT hash,revision,payload FROM submissions WHERE period=? AND version=? AND payload IS NOT NULL')
      .all(period, survey).map(row => entry(period, row))
  }

  function periods() {
    return db.prepare('SELECT DISTINCT period FROM submissions WHERE period>? AND version=? AND payload IS NOT NULL ORDER BY period DESC')
      .all(cutoff(), survey).map(row => String(row.period))
  }

  function cleanup() {
    db.prepare('DELETE FROM submissions WHERE period<=? AND version=?').run(cutoff(), survey)
  }

  function retry(body: Record<string, unknown>, enabled: boolean) {
    const result = prepare(body,enabled)
    return result.ok ? result : undefined
  }

  return { get, retry, write, entries, periods, cleanup }
}
