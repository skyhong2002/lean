import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { instruction, schema, parseRound, type Draft, type Selection } from './aiRound.ts'
import { skyQuality } from './skyQuality.ts'
import { eligibleBatch, previewRounds } from './load-play.ts'
import type { Bundle } from '../src/play/feeds.ts'

export async function generateDrafts(
  read: () => { bundle: Bundle; selections: Selection[] },
  ask: typeof skyQuality = skyQuality,
  clock: () => number = Date.now,
) {
  const { bundle, selections } = read()
  if (!Array.isArray(selections) || !selections.length || selections.length > 12)
    throw Error('請提供 1 到 12 組已核對選材。')
  const versions = selections.map((s) => eligibleBatch(bundle, s, clock()).scope.version)
  if (new Set(versions).size !== versions.length) throw Error('請移除重複選材。')
  const drafts: Draft[] = []
  for (const [i, version] of versions.entries()) {
    const current = read()
    const batch = eligibleBatch(current.bundle, current.selections[i], clock())
    if (batch.scope.version !== version) throw Error('選材已變更，請重新產生。')
    const response = await ask(instruction, batch.input, schema)
    const draft = { version, generatedAt: clock(), ...response }
    parseRound(batch, draft, clock())
    drafts.push(draft)
  }
  const latest = read()
  previewRounds(latest.bundle, latest.selections, drafts, clock())
  return drafts
}

if (import.meta.main) {
  const load = () => ({
    bundle: JSON.parse(readFileSync('private/play-data.json', 'utf8')),
    selections: JSON.parse(readFileSync('private/play-sources.json', 'utf8')),
  })
  const drafts = await generateDrafts(load)
  const path = 'private/play-drafts.json'
  const temp = path + '.' + process.pid
  writeFileSync(temp, JSON.stringify(drafts), { flag: 'wx', mode: 0o600 })
  renameSync(temp, path)
  for (const draft of drafts) console.log(draft.version, 'sky-quality', draft.model, '待人工覆核')
}
