import { expect, it } from 'vitest'
import { botCommand, botDraft } from '../server/bot'
import type { ReminderPoll } from '../src/topics/reminders'

const poll: ReminderPoll = {
  id: 'poll', version: 1, subject: '交通', status: 'published', publishedAt: 1, opensAt: 2, closesAt: 3,
}
const selection = { subjects: [poll.subject], frequency: 'each' } as const
const active = botCommand('friend', null, '訂閱', selection)

it('requires explicit opt-in, lets readers pause and forgets preferences on unlink', () => {
  expect(botCommand('friend', null, '訂閱')).toBeNull()
  expect(botCommand('friend', null, '加入好友', selection)).toBeNull()
  expect(botCommand('friend', active, '訂閱', selection)).toBe(active)
  const paused = botCommand('friend', active, '暫停')
  expect(botDraft('friend', paused, poll, [], 2)).toBeNull()
  expect(botCommand('friend', paused, '訂閱', selection)).toBe(paused)
  expect(botCommand('friend', paused, '恢復')).toEqual(active)
  const removed = botCommand('friend', paused, '解除綁定')
  expect(removed).toBeNull()
  expect(botCommand('nonfriend', active, '解除綁定')).toBeNull()
  expect(botCommand('friend', removed, '恢復')).toBeNull()
})

it.each(['group', 'room', 'nonfriend'] as const)('prevents subscriptions and drafts in %s', chat => {
  expect(botCommand(chat, null, '訂閱', selection)).toBeNull()
  if (chat !== 'nonfriend') expect(botCommand(chat, active, '解除綁定')).toBe(active)
  expect(botDraft(chat, active, poll, [], 2)).toBeNull()
})

it('uses only the public subject and fixed entrance for an open, undelivered poll', () => {
  const draft = botDraft('friend', active, poll, [], 2)
  expect(draft).toContain(poll.subject)
  expect(draft?.match(/https?:\/\/\S+/g)).toEqual(['https://lean.comeout.tw/'])
  expect(draft).not.toContain(poll.id)
  expect(botDraft('friend', active, poll, [{ id: poll.id, at: 2 }], 2)).toBeNull()
  expect(botDraft('friend', active, poll, [], 3)).toBeNull()
  expect(botDraft('friend', active, { ...poll, status: 'withdrawn' }, [], 2)).toBeNull()
  const subject = '交通\nhttps://example.org'
  const unsafe = botCommand('friend', null, '訂閱', { ...selection, subjects: [subject] })
  expect(botDraft('friend', unsafe, { ...poll, subject }, [], 2)).toBeNull()
})
