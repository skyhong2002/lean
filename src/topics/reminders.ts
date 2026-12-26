import type { AgendaItem } from './Agenda'

export type ReminderPoll = Omit<AgendaItem, 'activity24h'>
export type ReminderPreference = {
  consent: boolean
  state: 'active' | 'paused' | 'cancelled'
  subjects: readonly string[]
  frequency: 'each' | 'daily' | 'weekly'
}

// Only confirmed deliveries belong here. A delivery never implies participation.
export type ReminderDelivery = { id: string, at: number }

function validTime(value: number) {
  return Number.isSafeInteger(value) && Number.isFinite(+new Date(value))
}

export function openReminderPoll(poll: ReminderPoll, now: number) {
  const { id, version, subject, status, publishedAt, opensAt, closesAt } = poll
  return status === 'published' && !!id?.trim() && id === id.trim() && !!subject?.trim() &&
    Number.isSafeInteger(version) && version > 0 && [publishedAt, opensAt, closesAt, now].every(validTime) &&
    publishedAt <= now && opensAt <= now && now < closesAt
}

// Pass the latest revision and the recipient's delivery history at the time of dispatch.
// A correction to the same question must not trigger a second reminder.
export function reminderDue(
  poll: ReminderPoll, preference: ReminderPreference, deliveries: readonly ReminderDelivery[], now: number,
) {
  const { consent, state, subjects, frequency } = preference
  if (consent !== true || state !== 'active' || !openReminderPoll(poll, now) ||
    !Array.isArray(subjects) || !subjects.includes(poll.subject)) return false

  const days = frequency === 'each' ? 0 : frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : null
  return days !== null && deliveries.every(({ id, at }) => !!id?.trim() && id.trim() !== poll.id &&
    validTime(at) && now - at >= days * 86_400_000)
}
