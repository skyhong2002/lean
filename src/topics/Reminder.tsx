import { useEffect, useReducer, useState } from 'react'
import type { PollSpec } from './Poll'
import { openReminderPoll, reminderDue, type ReminderPoll } from './reminders'
import './blind.css'

type Props = { poll: PollSpec & ReminderPoll }
type Selection = { minutes: number, paused: boolean } | 'dismissed' | null

export function Reminder({ poll }: Props) {
  return <ClosingReminder key={JSON.stringify([poll.id, poll.version, poll.subject, poll.closesAt, poll.status])} poll={poll} />
}

function ClosingReminder({ poll }: Props) {
  const [tick, refresh] = useReducer((n: number) => n + 1, 0)
  const [selection, select] = useState<Selection>(null)
  const now = Date.now()
  const open = openReminderPoll(poll, now)
  const target = (minutes: number) => poll.closesAt - minutes * 60_000
  const options = [60, 15, 5, 1].filter(n => now < target(n))
  const reminder = selection === 'dismissed' ? null : selection
  const minutes = reminder?.minutes ?? options[0] ?? 0
  const next = target(minutes) > now ? target(minutes) : poll.closesAt

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(refresh, Math.min(next - Date.now(), 2_147_483_647))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [open, next, tick])

  if (!open) return null
  const due = reminder && now >= target(minutes) && reminderDue(poll, {
    consent: true, state: reminder.paused ? 'paused' : 'active', subjects: [poll.subject], frequency: 'each',
  }, [], now)

  return <section className="blind">
    <h3>本頁截止提醒</h3>
    <p className="blind-note">只在本頁提醒一次，不會推播或寄信。切換題目、離開或重新整理後就會清除。題目狀態依本頁最近一次更新為準。</p>
    <p role="status">
      {selection === 'dismissed' && '已關閉本題提醒。'}
      {!selection && (options.length ? '尚未開啟提醒。' : '距離截止只剩一分鐘內，無法設定提醒。')}
      {reminder?.paused && '已暫停提醒。'}
      {reminder && !reminder.paused && !due && `將在截止前 ${minutes} 分鐘提醒你。`}
      {due && <strong>「{poll.subject}」即將截止。<a href="#poll">前往作答</a></strong>}
    </p>
    <div className="blind-row">
      {!selection && options.map(n => <button key={n} type="button" className="btn"
        onClick={() => select({ minutes: n, paused: false })}>截止前 {n} 分鐘提醒我</button>)}
      {reminder && !due && <>
        <button type="button" className="btn" onClick={() => select({ minutes, paused: !reminder.paused })}>
          {reminder.paused ? '恢復提醒' : '暫停提醒'}
        </button>
        <button type="button" className="btn" onClick={() => select(null)}>取消提醒</button>
      </>}
      {due && <button type="button" className="btn" onClick={() => select('dismissed')}>關閉提醒</button>}
    </div>
  </section>
}
