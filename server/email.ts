import {
  reminderDue, type ReminderDelivery, type ReminderPoll, type ReminderPreference,
} from '../src/topics/reminders.ts'

export type EmailState = 'off' | 'pending' | 'confirmed' | 'cancelled' | 'bounced'

// One opt-in attempt. Only a verified event for this attempt may confirm it.
export function emailTransition(
  state: EmailState, event: 'opt-in' | 'verified' | 'cancel' | 'bounce',
): EmailState {
  if (state === 'cancelled' || state === 'bounced') return state
  if (event === 'cancel') return 'cancelled'
  if (event === 'bounce') return 'bounced'
  if (state === 'off' && event === 'opt-in') return 'pending'
  if (state === 'pending' && event === 'verified') return 'confirmed'
  return state
}

// One array of public poll IDs per proposed message. No delivery side effects.
export function emailBatches(
  state: EmailState, preference: ReminderPreference, polls: readonly ReminderPoll[],
  deliveries: readonly ReminderDelivery[], now: number,
): string[][] {
  if (state !== 'confirmed') return []
  // Never fall back to a superseded poll. Tied copies must all be eligible.
  const byId = new Map<string, ReminderPoll[]>()
  for (const poll of polls) {
    const revisions = byId.get(poll.id)
    if (revisions) revisions.push(poll)
    else byId.set(poll.id, [poll])
  }
  const ids: string[] = []
  for (const [id, revisions] of byId) {
    const newest = revisions.reduce((version, poll) => Math.max(version, poll.version), 0)
    const current = revisions.filter(poll => poll.version === newest)
    if (current.length && current.every(poll => reminderDue(poll, preference, deliveries, now))) ids.push(id)
  }
  if (!ids.length) return []
  return preference.frequency === 'each' ? ids.map(id => [id]) : [ids]
}
