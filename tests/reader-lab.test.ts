import { expect, it } from 'vitest'
import { realtime } from '../server/realtime'
import { classify, parseCard, readMessage, recoverCard } from '../src/lab/model'
import { cardText } from '../src/card'
import { MEDIA } from '../src/catalog'
import { observationPeriod } from '../src/model'

it('reflects a single response, edits, multiple readers, withdrawal and expiry', () => {
  const db = realtime()
  const input = { id: 'pts', receipt: 'a'.repeat(64), choices: ['blue', 'white'], consent: true }
  expect(db.read()).toEqual([])
  expect(db.write(input, 0)).toBe(true)
  expect(db.read(1)).toMatchObject([{ id: 'pts', total: 1, counts: { blue: 1, white: 1, green: 0 } }])
  expect(db.write({ ...input, choices: ['green'] }, 2)).toBe(true)
  expect(db.write({ ...input, receipt: 'b'.repeat(64) }, 3)).toBe(true)
  expect(db.read(4)).toMatchObject([{ total: 2, counts: { blue: 1, green: 1 } }])
  expect(db.write({ ...input, choices: null }, 5)).toBe(true)
  expect(db.read(6)).toMatchObject([{ total: 1, counts: { blue: 1, green: 0 } }])
  expect(JSON.stringify(db.read(6))).not.toContain(input.receipt)
  expect(db.read(28 * 86400000 + 3)).toEqual([])
})
it('rejects invalid or unconsented changes', () => {
  const db = realtime()
  const valid = { id: 'pts', receipt: 'a'.repeat(64), choices: ['blue'], consent: true }
  for (const patch of [
    { choices: [] },
    { choices: ['blue', 'skip'] },
    { choices: ['blue', 'blue'] },
    { id: 'unknown' },
    { receipt: 'x' },
    { consent: false },
  ]) {
    expect(db.write({ ...valid, ...patch })).toBe(false)
  }
  expect(db.read()).toEqual([])
})
it('accepts only selected answers, with the same period and valid media', () => {
  const period = observationPeriod()
  const card = cardText([{ name: '公視新聞', labels: ['偏藍', '偏綠'] }], period)
  expect(parseCard(card, MEDIA, period)).toEqual({ pts: ['blue', 'green'] })
  expect(
    parseCard(
      card,
      MEDIA.filter((m) => m.id !== 'pts'),
      period,
    ),
  ).toBeNull()
  expect(parseCard(card, MEDIA, 'another period')).toBeNull()
  expect(parseCard(card.replace('偏綠', '略過'), MEDIA, period)).toBeNull()
  expect(parseCard(card + 'more', MEDIA, period)).toBeNull()
  expect(classify(['blue'], ['blue', 'green'])).toBe('部分重疊')
  expect(classify(['green'], ['blue'])).toBe('選項不同')
  expect(classify(['varies'], ['varies'])).toBe('選項相同')
  for (const id of ['skip', 'unfamiliar', 'unsure'] as const) expect(classify([id], [id])).toBe('不比較')
})

it('keeps expiry observable to the broadcaster even after a new reader connects', () => {
  const db = realtime()
  const input = { id: 'pts', receipt: 'a'.repeat(64), choices: ['blue'], consent: true }
  expect(db.current(input.receipt, 'pts')).toBe(false)
  db.write(input)
  expect(db.current(input.receipt, 'pts')).toBe(true)
  expect(db.current(input.receipt, 'udn')).toBe(false)
  const later = Date.now() + 29 * 86400000
  expect(db.read(later)).toEqual([])
  expect(db.expire(later)).toBe(true)
  expect(db.expire(later)).toBe(false)
})

it('accepts a single wrapped chat message without following a link or mixing cards', () => {
  const period = observationPeriod()
  const card = cardText([{ name: '公視新聞', labels: ['依議題而異'] }], period)
  const link = 'https://preview.invalid/#/contribute/cna,pts'
  const wrapped = 'Sender 10:12\n' + link + '\n\n' + card + '\n來聊聊'
  expect(readMessage(wrapped, MEDIA, period, link).answers).toEqual({ pts: ['varies'] })
  expect(readMessage(wrapped + card, MEDIA, period, link).error).toBeTruthy()
  expect(readMessage(wrapped, MEDIA, period, link + 'x').error).toContain('名單')
  expect(readMessage(wrapped, MEDIA, 'yesterday', link).error).toContain('日期')
})

it('checks the invitation adjoining the card and rejects incomplete messages', () => {
  const period = observationPeriod()
  const card = cardText(
    [
      { name: '公視新聞', labels: ['偏藍'] },
      { name: '中央社', labels: ['偏綠'] },
    ],
    period,
  )
  const link = 'https://preview.invalid/#/contribute/cna,pts'
  const other = link + ',udn'
  expect(readMessage([other, link, '', card].join('\n'), MEDIA, period, link).answers).toEqual({
    pts: ['blue'],
    cna: ['green'],
  })
  expect(readMessage([link, other, '', card].join('\n'), MEDIA, period, link).error).toContain('名單')
  expect(readMessage(card.split('\n').slice(0, 5).join('\n'), MEDIA, period, link).error).toBeTruthy()
})

it('compares exchanged cards after midnight without relabeling old answers as current', () => {
  const day = (iso: string) => observationPeriod(new Date(iso + 'T12:00:00Z'))
  const today = day('2027-01-01'),
    prior = day('2026-12-31')
  const link = 'https://preview.invalid/#/contribute/cna,pts'
  const card = link + '\n\n' + cardText([{ name: '公視新聞', labels: ['偏藍'] }], prior)
  expect(recoverCard(card, MEDIA, link, today)).toEqual({ period: prior, answers: { pts: ['blue'] } })
  expect(readMessage(card, MEDIA, today, link).error).toContain('日期')
  for (const bad of [
    card + card,
    card.replace(prior, day('2027-01-02')),
    card.replace('12/31', '12/32'),
    card.replace('12/04', '12/09'),
    card.replace('cna', 'udn'),
    card.slice(0, -5),
  ]) {
    expect(recoverCard(bad, MEDIA, link, today).error).toBeTruthy()
  }
})
