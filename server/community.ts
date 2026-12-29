import { observationPeriod } from '../src/model.ts'
import type { DatabaseSync } from 'node:sqlite'
import { ballotStore, SCALE, surveyTables, TIERS, validatePeriod, type Ballots, type Survey } from './submissions.ts'
import { incidents } from './incidents.ts'
import { publication } from './publication.ts'
import { distribution, tierDistribution } from './distribution.ts'
import { VERSION } from '../src/community/types.ts'

export function community(db: DatabaseSync, key: Buffer, active: boolean) {
  return survey(db, key, active, VERSION, distribution)
}

export function tierCommunity(db: DatabaseSync, key: Buffer, active: boolean) {
  return survey(db, key, active, TIERS, tierDistribution)
}

export function scaleCommunity(db: DatabaseSync, key: Buffer, active: boolean) {
  return survey(db, key, active, SCALE, tierDistribution)
}

function survey<S extends Survey, R>(db: DatabaseSync, key: Buffer, active: boolean,
  version: S, summarize: (entries: Ballots[S][]) => R[]) {
  const store = ballotStore(db, key, version)
  const log = incidents(db, version)
  const gate = publication(db, version)
  const { releases } = surveyTables[version]

  // Never release two snapshots of the same population that can be
  // subtracted to identify an individual withdrawal.
  db.exec(`CREATE TABLE IF NOT EXISTS ${releases} (period TEXT PRIMARY KEY)`)
  function transaction<T>(operation:()=>T,write = false) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = operation()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function read(period:string,receipt:string,view:string | null) {
    validatePeriod(period)
    return transaction(() => {
      const windows = gate.windows().filter(w => !log.blocked(w.period))
      const status = receipt ? store.get(period,receipt) : null
      const selected = windows.find(w => view === null || w.period === view)
      const reports = selected ? summarize(store.entries(selected.period)) : []
      const result = {active,windows,reports,paused:gate.paused(),
        ...(version !== VERSION && {period,view:selected?.period ?? null, ...(period < observationPeriod() && {closed:true})})}
      return status === 'withdrawn' ? {...result,current:null,withdrawn:true} : {...result,current:status}
    })
  }
  function write(body:Record<string,unknown>) {
    return transaction(() => {
      const changes = db.prepare('SELECT total_changes() AS n')
      const before = changes.get()!.n
      const result = store.write(body,active)
      if (changes.get()!.n !== before) gate.invalidate(String(body.period))
      return result
    },true)
  }
  // For local administration only. No administrator operations in the HTTP handler.
  function manage(command:string, input:Record<string,unknown>) {
    return transaction(() => {
      switch (command) {
        case 'status': return {paused:gate.paused(),periods:store.periods(),windows:gate.windows(),incidents:log.list()}
        case 'pause': return gate.pause()
        case 'resume': return gate.resume()
        case 'reset': gate.pause(); return gate.clear()
        case 'file': {
          const row = log.file(input)
          gate.invalidate(String(row.period))
          return row
        }
        case 'review': return log.review(input)
        case 'approve': {
          validatePeriod(input.period)
          if (log.blocked(input.period)) throw Error('仍有未完成的覆核。')
          if (!summarize(store.entries(input.period)).length) throw Error('尚無符合公開門檻的結果。')
          const approved = db.prepare(`INSERT OR IGNORE INTO ${releases} VALUES(?)`).run(input.period)
          if (!approved.changes) throw Error('該期曾核准發布，不提供差分結果。')
          return gate.approve(input.period)
        }
        default: throw Error('可用指令為 status、pause、resume、reset、file、review、approve。')
      }
    },true)
  }
  // The write transaction rechecks the revision after any async source lookup.
  function retry(body: Record<string,unknown>) { return store.retry(body,active) }
  return { read, retry, write, manage, cleanup() { store.cleanup(); log.cleanup() } }
}
