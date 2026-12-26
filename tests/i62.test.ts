import { expect, it } from 'vitest'
import { emailBatches, emailTransition } from '../server/email'
import type { ReminderPoll, ReminderPreference } from '../src/topics/reminders'

const pref: ReminderPreference = { consent: true, state: 'active', subjects: ['交通'], frequency: 'each' }
const poll: ReminderPoll = {
  id: 'road', version: 1, subject: '交通', status: 'published', opensAt: 10, publishedAt: 10, closesAt: 20,
}

it('requires both a verified opt-in and current consent', () => {
  expect(emailTransition('off', 'verified')).toBe('off')
  const pending = emailTransition('off', 'opt-in')
  expect(pending).toBe('pending')
  expect(emailBatches(pending, pref, [poll], [], 10)).toEqual([])
  const verified = emailTransition(pending, 'verified')
  expect(verified).toBe('confirmed')
  expect(emailBatches(verified, { ...pref, consent: false }, [poll], [], 10)).toEqual([])
  expect(emailBatches(verified, pref, [poll], [], 10)).toEqual([['road']])
})

it.each(['cancel', 'bounce'] as const)('blocks late confirmations after %s', event => {
  for (const initial of ['pending', 'confirmed'] as const) {
    const stopped = emailTransition(initial, event)
    expect(emailTransition(stopped, 'verified')).toBe(stopped)
    expect(emailBatches(stopped, pref, [poll], [], 10)).toEqual([])
  }
})

it('plans single messages or one digest with unique open, unsent poll IDs only', () => {
  const polls: ReminderPoll[] = [
    poll, poll, { ...poll, id: 'rail' }, { ...poll, id: 'sent', version: 2 },
    { ...poll, id: 'closed', closesAt: 15 }, { ...poll, id: 'removed', status: 'withdrawn' },
  ]
  const history = [{ id: 'sent', at: 11 }]
  expect(emailBatches('confirmed', pref, polls, history, 15)).toEqual([['road'], ['rail']])
  const daily = { ...pref, frequency: 'daily' } as const
  expect(emailBatches('confirmed', daily, polls, [], 15)).toEqual([['road', 'rail', 'sent']])
  expect(emailBatches('confirmed', daily, polls, history, 15)).toEqual([])
  expect(emailBatches('confirmed', daily, polls, [], 20)).toEqual([])
})
