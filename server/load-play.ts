import { loadCoverage } from './attachCoverage.ts'
import { loadLogos } from './playLogos.ts'
import { posterData } from './posterData.ts'
import { fullRounds } from './fullText.ts'
import { posterChannels as playChannels } from './playChannels.ts'
import { existsSync, readFileSync } from 'node:fs'
import { parseRound, prepare, type Draft, type Selection } from './aiRound.ts'
import type { Bundle } from '../src/play/feeds.ts'

// Check the offline snapshot both before sending a batch and before exposing it in HTML.
export function eligibleBatch(bundle: Bundle, selection: Selection, now: number) {
  const batch = prepare(selection, now)
  for (const source of batch.scope.materials) {
    const id = source.source.slice(4)
    const outlet = bundle.rows.find((m) => m.id === id)
    const list = [...(outlet?.reference?.articles ?? []), ...(outlet?.politics?.articles ?? [])]
    if (
      !bundle.ranked.includes(id) ||
      !list.some(
        (a) => a.datePending === false && a.url === source.url && Date.parse(a.publishedAt) === source.publishedAt,
      )
    )
      throw Error('筆記與本機選材快照不符。')
  }
  return batch
}

export function previewRounds(bundle: Bundle, sources: Selection[], drafts: Draft[], now: number) {
  if (!Array.isArray(sources) || !Array.isArray(drafts) || sources.length !== drafts.length || sources.length > 12)
    throw Error()
  return sources.map((selection, i) => parseRound(eligibleBatch(bundle, selection, now), drafts[i], now))
}

export function playData() {
  const bundle: Bundle = JSON.parse(readFileSync('private/play-data.json', 'utf8'))
  loadLogos(bundle)
  bundle.channels = playChannels(bundle.ranked)
  bundle.traffic = posterData(bundle)
  bundle.rounds = []
  if (existsSync('private/play-full-results.json')) {
    try {
      bundle.rounds = fullRounds(
        bundle,
        JSON.parse(readFileSync('private/play-full-sources.json', 'utf8')),
        JSON.parse(readFileSync('private/play-full-results.json', 'utf8')),
        Date.now(),
      )
    } catch {
      if (process.env.LEAN_REQUIRE_AI === '1') throw Error('AI 題組無效，請重新核對來源版本或使用期限。')
      console.warn('AI 題組過期、失效或與本次名單不符。只打包一般媒體作答。')
    }
  }
  if (process.env.LEAN_REQUIRE_AI === '1' && !bundle.rounds.length) throw Error('缺少有效的 AI 加題。')
  loadCoverage(bundle)
  // Ease into the first question before asking readers to distinguish
  // a portal's own stories from syndicated coverage. Keep the chart ranking intact.
  if (bundle.ranked.length >= 4 && bundle.rows[0]?.id === 'yahoo') {
    const [portal] = bundle.rows.splice(0, 1)
    bundle.rows.splice(3, 0, portal)
  }
  return JSON.stringify(bundle).replaceAll('<', '\\u003c')
}
