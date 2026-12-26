import { CHANNELS, type Entry, type Report } from '../src/community/types.ts'
import { OPTIONS } from '../src/model.ts'

export function canPublish(counts: number[], total: number) {
  return total >= 20 && counts.every(n => (n === 0 || n >= 5) && total - n >= 5)
}

export function choiceCounts(rows: Entry[], id: string): Report['counts'] {
  return Object.fromEntries(OPTIONS.map(option => [
    option.id, rows.filter(entry => entry.answers[id]?.includes(option.id)).length,
  ])) as Report['counts']
}

export function sample(entries: Entry[], id: string): Report['sample'] {
  const rows = entries.filter(entry => entry.answers[id]?.length)
  const channels = Object.fromEntries(CHANNELS.map(channel => [
    channel, rows.filter(entry => entry.channel === channel).length,
  ])) as Record<Entry['channel'], number>
  if (!canPublish(Object.values(channels), rows.length)) return null

  const largest = Math.max(...Object.values(channels))
  const leaders = CHANNELS.filter(channel => channels[channel] === largest)
  const withheld = { channels, maxShift: null }
  if (leaders.length !== 1 || leaders[0] === 'unknown') return withheld

  // Comparing against the published total can reveal the excluded group's
  // choices by subtraction. Both sides must pass the same release checks.
  const main = rows.filter(entry => entry.channel === leaders[0])
  const rest = rows.filter(entry => entry.channel !== leaders[0])
  const removed = choiceCounts(main, id)
  const retained = choiceCounts(rest, id)
  if (!canPublish(Object.values(removed), main.length) ||
      !canPublish(Object.values(retained), rest.length)) return withheld

  const maxShift = Math.max(...OPTIONS.map(({ id: choice }) => {
    const before = (removed[choice] + retained[choice]) / rows.length
    const after = retained[choice] / rest.length
    return Math.abs(before - after) * 100
  }))
  return { channels, maxShift }
}
