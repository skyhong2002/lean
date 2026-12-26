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
  const ids = new Set<string>()
  for (const poll of polls) {
    if (reminderDue(poll, preference, deliveries, now)) ids.add(poll.id)
  }
  if (!ids.size) return []
  return preference.frequency === 'each' ? Array.from(ids, id => [id]) : [[...ids]]
}
