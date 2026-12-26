import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Reminder } from '../src/topics/Reminder'
import { reminderDue, type ReminderPoll, type ReminderPreference } from '../src/topics/reminders'

const day = 86_400_000
const now = 10 * day
const poll: ReminderPoll = {
  id: 'water', version: 2, subject: '用水', status: 'published',
  publishedAt: now, opensAt: now, closesAt: now + 15 * 60_000,
}
const preference: ReminderPreference = {
  consent: true, state: 'active', subjects: ['交通', poll.subject], frequency: 'each',
}

it('requires active consent and an explicit matching subject', () => {
  expect(reminderDue(poll, preference, [], now)).toBe(true)
  for (const patch of [
    { consent: false }, { consent: undefined }, { state: 'paused' }, { state: 'cancelled' },
    { subjects: [] }, { subjects: ['交通'] }, { subjects: '用水' }, { frequency: 'unknown' },
  ]) expect(reminderDue(poll, { ...preference, ...patch } as ReminderPreference, [], now)).toBe(false)
})

it('checks the latest publication state and time immediately before the reminder', () => {
  for (const patch of [
    { status: 'pending' }, { status: 'withdrawn' }, { publishedAt: now + 1 }, { opensAt: now + 1 },
    { closesAt: now }, { closesAt: Infinity }, { opensAt: NaN }, { version: 0 }, { id: ' ' },
  ]) expect(reminderDue({ ...poll, ...patch } as ReminderPoll, preference, [], now)).toBe(false)
  expect(reminderDue(poll, preference, [], poll.closesAt - 1)).toBe(true)
  expect(reminderDue(poll, preference, [], poll.closesAt)).toBe(false)
})

it('deduplicates by question across revisions and applies rolling frequency limits across subjects', () => {
  for (const frequency of ['each', 'daily', 'weekly'] as const) {
    const wait = frequency === 'each' ? 0 : frequency === 'daily' ? day : 7 * day
    const recent = { id: 'traffic', at: now - wait }
    const due = (at: number) => reminderDue(poll, { ...preference, frequency }, [{ ...recent, at }], now)
    expect(due(recent.at)).toBe(true)
    expect(due(recent.at + 1)).toBe(false)
    expect(due(NaN)).toBe(false)
    expect(reminderDue(poll, { ...preference, frequency }, [{ id: poll.id, at: 0 }, recent], now)).toBe(false)
  }
})

it('offers only future in-page reminders without copying choices or embedding an external destination', () => {
  const spec = { ...poll, question: '測試題目', choices: ['測試選項甲', '測試選項乙'], multiple: false }
  const render = (patch: Partial<ReminderPoll> = {}) =>
    renderToStaticMarkup(createElement(Reminder, { poll: { ...spec, ...patch } }))
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    const html = render()
    expect(html).toContain('尚未開啟提醒')
    expect(html).toContain('截止前 5 分鐘提醒我')
    expect(html).not.toMatch(/截止前 15 分鐘|href=|測試選項|測試題目|<form/)
    expect(render({ status: 'withdrawn' })).toBe('')
    expect(render({ closesAt: now + 60_000 })).not.toContain('<button')
    expect(render({ closesAt: now })).toBe('')
  } finally {
    clock.mockRestore()
  }
})
