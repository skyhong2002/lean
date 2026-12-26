import type { PollAnswer, PollSpec } from '../src/topics/Poll.tsx'
import { canPublish } from './sample.ts'

type Revision = Pick<PollSpec, 'id' | 'version'>
export type PollEntry = Revision & {
  submittedAt: number
  consent: boolean
  withdrawn: boolean
  answer: PollAnswer
}
type Approval = Revision & { approvedAt: number }

// The caller supplies one current row per receipt and the current review for
// this snapshot. A withdrawal or a reopened review must invalidate approval.
export function pollDistribution(poll: PollSpec, entries: readonly PollEntry[], approval: Approval | null, now: number) {
  const { id, version, opensAt, closesAt, choices, multiple } = poll
  if (!approval || approval.id !== id || approval.version !== version ||
    ![opensAt, closesAt, approval.approvedAt, now].every(Number.isSafeInteger) ||
    opensAt >= closesAt || closesAt > approval.approvedAt || approval.approvedAt > now ||
    !Number.isSafeInteger(version) || version < 1 || typeof multiple !== 'boolean' ||
    !Array.isArray(choices) || choices.length < 2 ||
    ![id, poll.subject, poll.question, ...choices].every(s => typeof s === 'string' && s.trim()) ||
    new Set([...choices.map(s => s.trim()), '尚未決定', '略過']).size !== choices.length + 2) return null

  const counts = choices.map(() => 0)
  let total = 0, undecided = 0, skip = 0
  for (const entry of entries) {
    if (entry.id !== id || entry.version !== version || entry.consent !== true || entry.withdrawn !== false ||
      !Number.isSafeInteger(entry.submittedAt) || entry.submittedAt < opensAt || entry.submittedAt >= closesAt) continue
    const { answer } = entry
    if (answer === 'undecided') undecided++
    else if (answer === 'skip') skip++
    else {
      if (!Array.isArray(answer) || !answer.length || (!multiple && answer.length !== 1) ||
        new Set(answer).size !== answer.length ||
        ![...answer].every(i => Number.isSafeInteger(i) && i >= 0 && i < choices.length)) continue
      for (const index of answer) counts[index]++
    }
    total++
  }

  if (!canPublish([...counts, undecided, skip], total)) return null
  return { id, version, opensAt, closesAt, multiple, total, counts, undecided, skip }
}
