import { readFileSync, accessSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { community, scaleCommunity, tierCommunity } from './community.ts'

const data = process.env.LEAN_DATA ?? 'private/local-server'
const key = readFileSync(process.env.LEAN_KEY_FILE ?? join(data,'answers.key'))
const file = join(data,'lean.sqlite')
accessSync(file)
const db = new DatabaseSync(file)
try {
  db.exec('PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON')
  const args = process.argv.slice(2)
  const survey = args[0] === 'tiers' ? tierCommunity : args[0] === 'scale' ? scaleCommunity : community
  const [command,input] = survey === community ? args : args.slice(1)
  const result = survey(db,key,false).manage(command,JSON.parse(input ?? '{}'))
  console.log(JSON.stringify(result ?? {ok:true},null,2))
} finally { db.close() }
