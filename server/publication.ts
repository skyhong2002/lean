import type { DatabaseSync } from 'node:sqlite'
import { VERSION, type WindowInfo } from '../src/community/types.ts'
import { observationPeriod } from '../src/model.ts'
import { cutoff, validatePeriod } from './submissions.ts'

const recruitment = '站內自願參與'

export function publication(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_pause (id INTEGER PRIMARY KEY CHECK(id=1));
    CREATE TABLE IF NOT EXISTS community_approvals (
      period TEXT PRIMARY KEY, version TEXT NOT NULL, recruitment TEXT NOT NULL, approved_at TEXT NOT NULL
    ) WITHOUT ROWID;
  `)

  function paused() {
    return Boolean(db.prepare('SELECT id FROM community_pause WHERE id=1').get())
  }

  function approve(period: string) {
    validatePeriod(period)
    if (period >= observationPeriod()) throw Error('收件日尚未結束。')
    const expired = cutoff()
    if (period <= expired) throw Error('已超過保存期限。')
    db.prepare('DELETE FROM community_approvals WHERE period<=?').run(expired)
    db.prepare('INSERT OR REPLACE INTO community_approvals VALUES(?,?,?,?)')
      .run(period, VERSION, recruitment, new Date().toISOString())
  }

  function windows(): WindowInfo[] {
    const approvals = db.prepare(`
      SELECT period, approved_at FROM community_approvals
      WHERE version=? AND recruitment=? AND period>? AND period<?
        AND NOT EXISTS (SELECT 1 FROM community_pause)
      ORDER BY period DESC
    `).all(VERSION, recruitment, cutoff(), observationPeriod())
    return approvals.map(row => {
      const period = String(row.period)
      // The 28-day recall period ends on the single day open to submissions.
      const day = period.slice(-10).replaceAll('/', '-')
      return {
        period, version: VERSION, recruitment,
        start: day + 'T00:00:00+08:00', end: day + 'T23:59:59+08:00',
        updatedAt: String(row.approved_at),
      }
    })
  }

  return {
    pause() { db.exec('INSERT OR IGNORE INTO community_pause VALUES(1)') },
    resume() { db.exec('DELETE FROM community_pause') },
    paused, approve, windows,
    invalidate(period: string) { db.prepare('DELETE FROM community_approvals WHERE period=?').run(period) },
    clear() { db.exec('DELETE FROM community_approvals') },
  }
}
