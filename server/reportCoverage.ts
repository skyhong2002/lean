import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { ALL_MEDIA } from '../src/catalog.ts'
import { references, type Bundle, type Reference } from '../src/play/feeds.ts'
import { relatedReports, reportCandidates, reportQueries } from './reportMetadata.ts'
import { reportExcerpt } from './reportExcerpt.ts'
import { creditYahoo } from './playBylines.ts'

const source: Bundle = JSON.parse(readFileSync('private/play-data.json', 'utf8'))
const rows: Record<string, Record<string, Reference>> = {}
const path = 'private/play-coverage.json'
function save() {
  writeFileSync(path + '.tmp', JSON.stringify({ base: source.fetchedAt, rows }))
  renameSync(path + '.tmp', path)
}
// Throttle both article and comparison requests on the same public quota.
let start = 0
async function pace() {
  await wait(Math.max(0, start + 1250 - Date.now()))
  start = Date.now()
}
for (const { id } of source.rows) {
  if (!ALL_MEDIA.some((m) => m.id === id)) continue
  for (const q of Object.keys(reportQueries)) {
    await pace()
    const group = await references(id, q, 20).catch(() => null)
    if (!group) break
    if (id === 'yahoo')
      group.articles = group.articles.filter((a) => new URL(a.url).hostname === 'tw.news.yahoo.com')
    group.articles = reportCandidates(group.articles, q)
    if (!group.articles.length) continue
    if (id === 'yahoo' && q === '立院') await creditYahoo(group)
    rows[id] = { [q]: group }
    console.log(id, q, group.articles.length)
    break
  }
}
if (!Object.keys(rows).length) throw Error('沒有取得可供比較的報導。')
for (const [id, groups] of Object.entries(rows)) {
  for (const group of Object.values(groups)) {
    for (const a of group.articles) {
      if (!a.summary && !a.datePending && Date.parse(a.publishedAt) + 604800000 > Date.now()) {
        await pace()
        a.excerpt = await reportExcerpt(id, a).catch(() => undefined)
      }
    }
    for (const a of group.articles.slice(0, 3)) {
      if (!a.id) continue
      await pace()
      const matches = await relatedReports(id, a)
      if (matches.length) a.related = matches
    }
    console.log(
      'related',
      id,
      group.articles.map((a) => a.related?.length ?? 0),
    )
  }
}
save()
