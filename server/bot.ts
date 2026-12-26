import { reminderDue, type ReminderDelivery, type ReminderPoll, type ReminderPreference } from '../src/topics/reminders.ts'

type Chat = 'friend' | 'nonfriend' | 'group' | 'room'
type Selection = Pick<ReminderPreference, 'subjects' | 'frequency'>

// Only for verified events. The selection comes from a separate opt-in screen.
export function botCommand(chat: Chat, current: ReminderPreference | null, command: string,
  selection?: Selection): ReminderPreference | null {
  if (command === '解除綁定' && (chat === 'friend' || chat === 'nonfriend')) return null
  if (chat !== 'friend') return current
  if (command === '訂閱' && !current && selection?.subjects.length) {
    const { subjects, frequency } = selection
    return { consent: true, state: 'active', subjects: [...subjects], frequency }
  }
  if (current?.consent && command === '暫停' && current.state === 'active') return { ...current, state: 'paused' }
  if (current?.consent && command === '恢復' && current.state === 'paused') return { ...current, state: 'active' }
  return current
}

// Plain text only. Restrict the reviewed subject so it cannot insert another link.
export function botDraft(chat: Chat, preference: ReminderPreference | null,
  poll: ReminderPoll, deliveries: readonly ReminderDelivery[], now: number) {
  if (chat !== 'friend' || !preference || !reminderDue(poll, preference, deliveries, now) ||
    !/^[\p{Script=Han}a-zA-Z0-9 ，、！？「」（）]{1,80}$/u.test(poll.subject)) return null
  return `新投票「${poll.subject}」\n請到 Lean 站內作答，開啟連結不會送出答案。\nhttps://lean.comeout.tw/\n暫停通知請回覆「暫停」，取消請回覆「解除綁定」。`
}
