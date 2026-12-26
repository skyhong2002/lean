import { useEffect, useState } from 'react'
import './blind.css'

export type PollSpec = {
  id: string
  version: number
  subject: string
  question: string
  choices: string[]
  multiple: boolean
  opensAt: number
  closesAt: number
}

const alternatives = { undecided: '尚未決定', skip: '略過' }
type Option = number | keyof typeof alternatives
export type PollAnswer = number[] | keyof typeof alternatives

export function togglePoll(answer: PollAnswer, option: Option, multiple: boolean): PollAnswer {
  if (typeof option === 'string') return answer === option ? [] : option
  if (!Array.isArray(answer)) return [option]
  if (answer.includes(option)) return answer.filter(i => i !== option)
  return multiple ? [...answer, option] : [option]
}

const taipei = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium',
})

export function Poll({ poll }: { poll: PollSpec }) {
  const { opensAt, closesAt, choices } = poll
  const labels = Array.isArray(choices) ? [...choices, ...Object.values(alternatives)] : []
  if (![opensAt, closesAt].every(t => Number.isSafeInteger(t) && Number.isFinite(+new Date(t))) ||
    opensAt >= closesAt || !Number.isSafeInteger(poll.version) || poll.version < 1 ||
    typeof poll.multiple !== 'boolean' || !Array.isArray(choices) || choices.length < 2 ||
    ![poll.id, poll.subject, poll.question, ...labels].every(s => typeof s === 'string' && s.trim()) ||
    new Set(labels.map(s => s.trim())).size !== labels.length) {
    return <p role="status">題目資料不完整，暫時無法作答。</p>
  }
  return <TimedPoll key={JSON.stringify(poll)} poll={poll} />
}

function TimedPoll({ poll }: { poll: PollSpec }) {
  const { opensAt, closesAt } = poll
  const [now, setNow] = useState(Date.now)
  const boundary = now < opensAt ? opensAt : closesAt
  useEffect(() => {
    if (now >= closesAt) return
    const refresh = () => setNow(Date.now())
    // Browser timers wrap for delays longer than about 25 days.
    const timer = window.setTimeout(refresh, Math.min(boundary - Date.now(), 2_147_483_647))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now, boundary, closesAt])

  return <section className="blind">
    <h3>{poll.subject} · 第 {poll.version} 版</h3>
    <p className="blind-note">臺灣時間　{taipei.format(opensAt)} 至 {taipei.format(closesAt)}</p>
    <p><strong>{poll.question}</strong>（{poll.multiple ? '可複選' : '單選'}）</p>
    {now < opensAt ? <p role="status">尚未開放作答。</p>
      : now >= closesAt ? <p role="status">已截止，目前沒有可公開的回覆分布。</p>
      : <PrivateAnswer poll={poll} />}
  </section>
}

function PrivateAnswer({ poll }: { poll: PollSpec }) {
  const [answer, setAnswer] = useState<PollAnswer>([])
  const selected = Array.isArray(answer) ? answer.map(i => poll.choices[i]).join('、') : alternatives[answer]
  useEffect(() => {
    const clear = () => setAnswer([])
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])

  function button(option: Option, label: string) {
    const pressed = typeof option === 'number' ? Array.isArray(answer) && answer.includes(option) : answer === option
    return <button key={option} className="btn" type="button" aria-pressed={pressed} onClick={() => {
      const now = Date.now()
      if (poll.opensAt <= now && now < poll.closesAt) setAnswer(previous => togglePoll(previous, option, poll.multiple))
    }}>{label}</button>
  }

  return <fieldset>
    <legend>你的看法</legend>
    <p className="blind-note">回答只留在這一題，不會上傳、計票或評分。選「尚未決定」或「略過」會取代其他選擇。</p>
    <div className="blind-row">
      {poll.choices.map((label, i) => button(i, label))}
      {button('undecided', alternatives.undecided)}
      {button('skip', alternatives.skip)}
    </div>
    <p role="status">目前：{selected || '尚未選擇'}</p>
    <button type="button" className="btn" disabled={!selected} onClick={() => setAnswer([])}>清除選擇</button>
  </fieldset>
}
