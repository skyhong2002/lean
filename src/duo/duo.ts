import { ALL_MEDIA } from '../catalog.ts'
import { observationPeriod, type Media } from '../model.ts'
import { parseScaleCard } from './scalePoster.ts'
import type { Ratings } from './scale.ts'

// A fresh invitation is a canonical list. Do not encode the order of taps,
// a receipt, the current respondent or their observations in the URL.
export function invite(ids: readonly string[]) {
  const ordered = ALL_MEDIA.filter((m) => ids.includes(m.id)).map((m) => m.id)
  return ordered.length && ordered.length === ids.length ? '#pair/' + ordered.join(',') : ''
}

export function readInvite(hash: string) {
  const ids = hash.slice(6).split(',')
  return hash && hash.length < 1200 && hash === invite(ids) ? ids : []
}

export function compare(input: string, media: readonly Media[], answers: Ratings, now = new Date()) {
  const period = input.trim().split(/\r?\n/)[1] ?? ''
  if (!/^\d{4}\/\d\d\/\d\d – \d{4}\/\d\d\/\d\d$/.test(period)) return null
  const end = new Date(period.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00')
  if (!Number.isFinite(+end) || end > now || observationPeriod(end) !== period) return null
  const rows = parseScaleCard(input, period, media)
  if (!rows) return null
  const matches = rows
    .flatMap((row) => {
      const mine = answers[row.id]
      return typeof mine === 'number' ? [{ ...row, mine, distance: Math.abs(mine - row.point) }] : []
    })
    .sort((a, b) => b.distance - a.distance)
  return { period, matches }
}
