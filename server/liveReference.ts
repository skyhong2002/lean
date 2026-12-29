import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { LiveReference } from '../src/liveReference.ts'
import { fullRounds, type Plan } from './fullText.ts'

type LocalPreview = { origin: string; host?: string; remoteAddress?: string }

function isLocal({ origin, host, remoteAddress }: LocalPreview) {
  const url = URL.parse(origin)
  return (
    url?.origin === origin &&
    url.host === host &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress ?? '')
  )
}

function publicUntil(plans: Plan[], now: number) {
  let until = Infinity
  for (const plan of plans) {
    for (const { publication: permit } of plan.items) {
      if (
        permit?.approved !== true ||
        typeof permit.reference !== 'string' ||
        !permit.reference.trim() ||
        !Number.isSafeInteger(permit.startsAt) ||
        !Number.isSafeInteger(permit.expiresAt) ||
        permit.startsAt > now ||
        permit.expiresAt <= now
      )
        return 0
      until = Math.min(until, permit.expiresAt)
    }
  }
  return until
}

// This is read-only. Only the offline editorial command contacts the gateway.
// Recheck the selected revisions and permissions on every read, even if the
// result file itself has not changed.
export async function liveReference(directory?: string, preview?: LocalPreview): Promise<LiveReference[]> {
  if (!directory) return []
  const load = async (name: string) => JSON.parse(await readFile(join(directory, name), 'utf8'))
  try {
    const plans: Plan[] = await load('play-full-sources.json')
    const local = preview && isLocal(preview)
    const until = local ? Infinity : publicUntil(plans, Date.now())
    if (!until) return []
    const [bundle, saved] = await Promise.all([load('play-data.json'), load('play-full-results.json')])
    const now = Date.now()
    if (until <= now) return []
    // All publication grants are covered by the original selection version.
    const rounds = fullRounds(bundle, plans, saved, now)
    return rounds.map(({ topic, target, start, end, generatedAt, expiresAt, model, sources }) => ({
      topic,
      target,
      start,
      end,
      generatedAt,
      expiresAt: Math.min(until, expiresAt),
      model,
      // An explicit projection keeps quotations, titles, licensed excerpts,
      // quiz answers and internal selection notes out of the public response.
      sources: sources.map((s) => ({
        mediaId: s.medium,
        articleId: s.articleId!,
        url: s.url,
        publishedAt: s.publishedAt,
        chars: s.chars!,
        headlineTone: s.headlineTone!,
        tone: s.tone,
        // Free-form reasoning may repeat a licensed excerpt verbatim.
        ...(local && { note: s.reading.status === 'unknown' ? s.reading.reason : s.reading.finding }),
      })),
    }))
  } catch {
    // Missing, revoked, stale and inconsistent snapshots all have no result.
    return []
  }
}
