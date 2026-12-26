import type { Answers } from './model'

export type User = {
  id: string
  username: string | null
  name: string
  provider: 'google' | 'password'
  theme: 'system' | 'light' | 'dark'
}
export type Session = { user: User | null; google: boolean; media: boolean }
export type Saved = { id: string; period: string; answers: Answers; createdAt: string }

// A cookie may have changed in another tab. Never write one tab's draft
// to a different account, even if its session cookie is valid.
let identity: string | undefined
let revision = 0
export function bindAccount(user: User | null) {
  if (identity !== user?.id) revision++
  identity = user?.id
}

export async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const before = revision
  const headers = new Headers({ Accept: 'application/json' })
  if (body) headers.set('Content-Type', 'application/json')
  if (identity) headers.set('X-Lean-User', identity)
  let res: Response
  try {
    res = await fetch(path, {
      method: body ? 'POST' : 'GET', headers, cache: 'no-store',
      credentials: 'same-origin', redirect: 'error',
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    })
  } catch { throw new Error('目前無法連線，請稍後再試。') }
  if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('帳號服務目前無法使用。')
  const value = await res.json()
  if (before !== revision) throw new Error('登入狀態已改變。')
  if (!res.ok) {
    if (res.status === 401 && identity && path !== '/api/login') window.dispatchEvent(new Event('lean-session-ended'))
    throw new Error(value.error || '操作未完成，請稍後再試。')
  }
  return value as T
}
