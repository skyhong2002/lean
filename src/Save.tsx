import { useState } from 'react'
import { Bookmark, Check } from 'lucide-react'
import { api, type User } from './api'
import type { Answers } from './model'

type Props = {
  user: User | null
  period: string
  answers: Answers
  onLogin: () => void
  onHistory: () => void
}

export function Save({user,period,answers,onLogin,onHistory}: Props) {
  const [state,setState] = useState<'ready'|'busy'|'done'>('ready')
  const [error,setError] = useState('')
  async function save() {
    if (state !== 'ready') return
    setState('busy')
    setError('')
    try {
      await api('/api/history',{period,answers})
      setState('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : '未儲存，請重試。')
      setState('ready')
    }
  }
  return <div className="save-row">
    {state === 'done' ? <>
      <button className="btn" onClick={onHistory}><Check size={17}/>查看作答紀錄</button>
      <p aria-live="polite">已儲存這次回答</p>
    </> : <>
      <button className="btn" disabled={state === 'busy'} onClick={user ? save : onLogin}>
        <Bookmark size={17}/>{!user ? '登入後儲存' : state === 'busy' ? '儲存中…' : '儲存這次回答'}
      </button>
      <p>按下儲存才會把所有標註與略過項目存到{user ? '「' + user.name + '」的' : ''}私人紀錄，供你跨裝置查看。不納入群體統計。</p>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>
}
