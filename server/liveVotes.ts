import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import { ALL_MEDIA } from '../src/catalog.ts'
import {
  LIVE_DAYS,
  LIVE_POLICY,
  type LiveKind,
  type LiveMine,
  type LivePublic,
  type LiveSubmission,
} from '../src/liveContract.ts'
import { open, seal } from './privacy.ts'
import { SubmissionError } from './submissions.ts'

const lifetime = LIVE_DAYS * 86_400_000
const media = new Set(ALL_MEDIA.map((item) => item.id))
type VoteSource = 'manual' | 'card'
type Votes = Record<string, { value: number; submittedAt: number; source?: VoteSource }>
type Row = Record<string, SQLOutputValue>

export function validRatings(answers: unknown): answers is Record<string, number> {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false
  const rows = Object.entries(answers)
  return rows.length > 0 && rows.every(
    ([id, value]) => media.has(id) && Number.isInteger(value) && value >= 0 && value <= 4,
  )
}

export function validateLive(body: Record<string, unknown>): asserts body is LiveSubmission {
  const { policy, consent, answers, revision } = body
  if (
    consent !== true ||
    policy !== LIVE_POLICY ||
    Object.keys(body).some((k) => !['policy', 'consent', 'answers', 'revision'].includes(k)) ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !validRatings(answers)
  )
    throw new SubmissionError(400, '請確認提交內容及即時公開的同意條款。')
}

// Generated cards and manual submissions share one encrypted record per
// account and game. Pre-existing votes have no source field.
export function liveVotes(db: DatabaseSync, key: Buffer, enabled: Record<LiveKind, boolean>) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS live_votes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('scale', 'tiers')),
      policy TEXT NOT NULL, revision INTEGER NOT NULL,
      payload BLOB, next_expiry INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS live_expiry ON live_votes(next_expiry);
  `)
  const find = db.prepare('SELECT * FROM live_votes WHERE user_id=? AND kind=?')
  const save = db.prepare(`
    INSERT INTO live_votes(user_id,kind,policy,revision,payload,next_expiry) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id,kind) DO UPDATE SET policy=excluded.policy, revision=excluded.revision,
      payload=excluded.payload, next_expiry=excluded.next_expiry
  `)
  const entries = db.prepare('SELECT * FROM live_votes WHERE kind=? AND policy=? AND payload IS NOT NULL')
  const expired = db.prepare('SELECT * FROM live_votes WHERE next_expiry<=?')
  const remove = db.prepare('DELETE FROM live_votes WHERE user_id=? AND kind=?')
  const binding = (user: string, kind: LiveKind, policy: string, revision: number) =>
    ['live', user, kind, policy, revision].join(':')

  function valid(row: Row | undefined, now: number): Votes {
    if (!row?.payload) return {}
    const votes: Votes = open(
      key,
      binding(String(row.user_id), row.kind as LiveKind, String(row.policy), Number(row.revision)),
      row.payload as Uint8Array,
    )
    for (const [id, vote] of Object.entries(votes)) {
      if (vote.submittedAt + lifetime <= now) delete votes[id]
    }
    return votes
  }

  function store(user: string, kind: LiveKind, policy: string, revision: number, votes: Votes) {
    const times = Object.values(votes).map((vote) => vote.submittedAt)
    const payload = seal(key, binding(user, kind, policy, revision), votes)
    save.run(user, kind, policy, revision, payload, Math.min(...times) + lifetime)
  }

  function transaction<T>(operation: () => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function cleanup() {
    const now = Date.now()
    transaction(() => {
      for (const row of expired.all(now)) {
        const votes = valid(row, now)
        if (!Object.keys(votes).length) remove.run(row.user_id, row.kind)
        else store(String(row.user_id), row.kind as LiveKind, String(row.policy), Number(row.revision), votes)
      }
    })
  }

  function mine(user: string, kind: LiveKind): LiveMine {
    const row = find.get(user, kind)
    return {
      active: enabled[kind],
      revision: Number(row?.revision ?? 0),
      answers: Object.fromEntries(
        Object.entries(valid(row, Date.now())).map(([id, vote]) => [id, vote.value]),
      ),
    }
  }

  function write(
    user: string,
    kind: LiveKind,
    revision: number,
    answers?: LiveSubmission['answers'],
    source: VoteSource = 'manual',
  ): LiveMine {
    return transaction(() => {
      const row = find.get(user, kind)
      if (revision !== Number(row?.revision ?? 0))
        throw new SubmissionError(409, '這份評分已在別處變更，請重新檢查。')
      const now = Date.now()
      const votes: Votes = {}
      if (answers) {
        if (!enabled[kind]) throw new SubmissionError(403, '目前暫停收件。')
        if (row && row.policy !== LIVE_POLICY)
          throw new SubmissionError(409, '請先撤回舊版評分，再重新提交。')
        Object.assign(votes, valid(row, now))
        let changed = false
        for (const [id, value] of Object.entries(answers)) {
          if (votes[id]?.value === value) continue
          votes[id] = { value, submittedAt: now, source }
          changed = true
        }
        // Reopening the same result must not invalidate a withdrawal or renew its votes.
        if (!changed) return mine(user, kind)
        // Once cleanup removes the row, start a new revision range. An old
        // tab must not be able to withdraw or overwrite the next ballot.
        store(user, kind, LIVE_POLICY, row ? revision + 1 : now, votes)
      } else if (row?.payload) {
        // Erase answers immediately. Retain the revision to reject stale writes,
        // without extending the original expiry or creating a row for a nonvoter.
        save.run(user, kind, LIVE_POLICY, revision + 1, null, row.next_expiry)
      }
      return mine(user, kind)
    })
  }

  // Cache counts only. Local writes (including account deletion), external
  // commits and the first expiring vote all invalidate the cached distribution.
  const versions = db.prepare(
    'SELECT total_changes() AS local, data_version AS external FROM pragma_data_version',
  )
  const cache = new Map<
    LiveKind,
    { local: SQLOutputValue; external: SQLOutputValue; until: number; result: LivePublic }
  >()
  function read(kind: LiveKind): LivePublic {
    const now = Date.now()
    const { local, external } = versions.get()!
    const hit = cache.get(kind)
    if (hit && hit.until > now && hit.local === local && hit.external === external) return hit.result
    let until = Infinity
    const counts = new Map<string, number[]>()
    for (const row of entries.iterate(kind, LIVE_POLICY)) {
      for (const [id, vote] of Object.entries(valid(row, now))) {
        until = Math.min(until, vote.submittedAt + lifetime)
        const levels = counts.get(id) ?? [0, 0, 0, 0, 0]
        levels[vote.value]++
        counts.set(id, levels)
      }
    }
    // Stable order prevents the public response from disclosing submission order.
    const rows = Array.from(counts, ([mediaId, counts]) => ({ mediaId, counts })).sort((a, b) =>
      a.mediaId.localeCompare(b.mediaId),
    )
    const result = { active: enabled[kind], rows }
    cache.set(kind, { local, external, until, result })
    return result
  }

  return { read, mine, write, cleanup, active: (kind: LiveKind) => enabled[kind] }
}
