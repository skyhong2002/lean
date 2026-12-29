import type { DatabaseSync } from 'node:sqlite'
import { VERSION } from '../src/community/types.ts'
import { cutoff, validatePeriod, surveyTables, type Survey } from './submissions.ts'

const categories = ['duplicate', 'multi-account', 'concentration', 'shared-network']
const conclusions = ['false-positive', 'no-action', 'needs-correction', 'corrected']

// Manual, wave-level reports only. A hold never edits or excludes individual answers.
export function incidents(db: DatabaseSync, version: Survey = VERSION) {
  const table = surveyTables[version].incidents
  db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, period TEXT NOT NULL,
    category TEXT NOT NULL, estimated INTEGER NOT NULL, filedAt TEXT NOT NULL,
    conclusion TEXT, reviewedAt TEXT, resolution TEXT, resolvedAt TEXT
  ) STRICT`)

  function file(input: Record<string, unknown>) {
    const { period, category, estimated } = input
    validatePeriod(period)
    if (period <= cutoff()) throw Error('已超過保存期限。')
    if (Object.keys(input).some(k => !['period','category','estimated'].includes(k)) ||
      typeof category !== 'string' || !categories.includes(category) ||
      typeof estimated !== 'number' || !Number.isSafeInteger(estimated) || estimated < 0)
      throw Error('請只提供觀察期間、異常類別及估計影響份數。')
    return db.prepare(`INSERT INTO ${table} (period,category,estimated,filedAt)
      VALUES (?,?,?,?) RETURNING *`).get(period, category, estimated, new Date().toISOString())!
  }

  function review(input: Record<string, unknown>) {
    const { id, conclusion } = input
    if (Object.keys(input).some(k => !['id','conclusion'].includes(k)) ||
      typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 ||
      typeof conclusion !== 'string' || !conclusions.includes(conclusion))
      throw Error('請只提供通報編號及覆核結論。')

    // Preserve the initial finding when a correction is confirmed or overturned.
    const row = db.prepare(`UPDATE ${table} SET
      conclusion=coalesce(conclusion,?1), reviewedAt=coalesce(reviewedAt,?2),
      resolution=CASE WHEN conclusion IS NOT NULL THEN ?1 END,
      resolvedAt=CASE WHEN conclusion IS NOT NULL THEN ?2 END
      WHERE id=?3 AND period>?4 AND resolution IS NULL AND (
        (conclusion IS NULL AND ?1!='corrected') OR
        (conclusion='needs-correction' AND ?1 IN ('corrected','false-positive'))
      ) RETURNING *`).get(conclusion, new Date().toISOString(), id, cutoff())
    if (!row) throw Error('查無通報或目前狀態不允許這項覆核。')
    return row
  }

  function blocked(period: string) {
    return period > cutoff() && !!db.prepare(`SELECT 1 FROM ${table} WHERE period=?
      AND (conclusion IS NULL OR (conclusion='needs-correction' AND resolution IS NULL)) LIMIT 1`).get(period)
  }

  function list() {
    return db.prepare(`SELECT * FROM ${table} WHERE period>? ORDER BY id DESC`).all(cutoff())
  }

  function cleanup() {
    db.prepare(`DELETE FROM ${table} WHERE period<=?`).run(cutoff())
  }

  return { list, file, review, blocked, cleanup }
}
