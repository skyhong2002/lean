import { ALL_MEDIA } from './catalog'
import { useContext, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, History, LogOut, RefreshCw, Settings, Trash2, Undo2 } from 'lucide-react'
import { api, type Saved, type User } from './api'
import { Directory, DirectoryStatus } from './live'
import { answerLabels, summary } from './model'
import { ReaderProfile } from './ReaderProfile'
import './account.css'

type AccountProps = {
  user: User | null
  google: boolean
  screen: 'login' | 'settings' | 'history'
  onUser: (user: User | null) => void
  onRestore?: (row: Saved) => void
  onNavigate: (page: 'home' | 'login' | 'history' | 'settings' | 'ballot') => void
  hasDraft: boolean
  oauthError: boolean
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作未完成，請稍後再試。'
}

export function Account(props: AccountProps) {
  const { user, screen } = props
  if (!user) return <Login {...props} />
  if (screen === 'history') return <HistoryPage key={user.id} {...props} user={user} />
  return <SettingsPage key={user.id} {...props} user={user} />
}

export function ArchiveTabs({ withdraw = false }: { withdraw?: boolean }) {
  return (
    <nav className="reader-tabs" aria-label="舊版回答">
      <a href="#/history" aria-current={!withdraw ? 'page' : undefined}>
        <History size={16} aria-hidden />舊版作答紀錄
      </a>
      <a href="#/withdraw" aria-current={withdraw ? 'page' : undefined}>
        <Undo2 size={16} aria-hidden />撤回舊版回答
      </a>
    </nav>
  )
}

function NameField({ name = '' }: { name?: string }) {
  return <div className="account-field">
    <label htmlFor="display-name">顯示名稱</label>
    <input id="display-name" name="name" autoComplete="nickname" defaultValue={name}
      required maxLength={40} pattern=".*\S.*" title="請輸入 1 至 40 個字，不能全部是空白。" />
    <small>1 至 40 個字，可用暱稱。</small>
  </div>
}

function Login({ google, oauthError, onUser, onNavigate, onRestore, hasDraft }: AccountProps) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(oauthError ? 'Google 登入未完成，請重試或使用帳號和密碼。' : '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const username = String(fields.get('username'))
    const password = String(fields.get('password'))
    const name = String(fields.get('name') ?? '').trim()
    setError('')
    setBusy(true)
    try {
      const { user } = await api<{ user: User }>(register ? '/api/register' : '/api/login',
        register ? { username, password, name } : { username, password })
      onUser(user)
      onNavigate(hasDraft ? 'ballot' : 'home')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return <main className="flow account account-login">
    <div className="flow-heading">
      <div>
        <h1>{register ? '建立帳號' : '登入 Lean'}</h1>
        <p>{onRestore ? '登入後可以儲存作答紀錄，也可以不登入直接標註。' : '登入後可查看或刪除舊版作答紀錄。'}</p>
      </div>
    </div>
    {!onRestore && <ArchiveTabs />}
    {!onRestore && error && <p className="account-alert" role="alert">{error}</p>}
    {!onRestore && google && (
      <a className="reader-action" href="/auth/google" onClick={event => { if (busy) event.preventDefault() }}>
        使用 Google 登入 <ArrowRight size={16} aria-hidden />
      </a>
    )}
    <div className="flow-panel account-panel">
      <div className="account-switch">
        {[false, true].map(mode => (
          <button key={String(mode)} type="button" aria-pressed={register === mode} disabled={busy}
            onClick={() => { setRegister(mode); setError('') }}>{mode ? '註冊' : '帳號登入'}</button>
        ))}
      </div>
      <form key={String(register)} onSubmit={submit} method="post" className="account-form">
        <div className="account-field">
          <label htmlFor="username">帳號</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            required minLength={3} maxLength={32} pattern="[a-z0-9_]{3,32}" title="請使用 3 至 32 個小寫英文字母、數字或底線。"
            aria-describedby="username-hint" />
          <small id="username-hint">限小寫英文、數字和底線，共 3 至 32 字。請勿輸入電子郵件。</small>
        </div>
        {register && <NameField />}
        <div className="account-field">
          <label htmlFor="password">密碼</label>
          <input id="password" name="password" type="password" required minLength={12} maxLength={128}
            autoComplete={register ? 'new-password' : 'current-password'} aria-describedby="password-hint" />
          <small id="password-hint">12 至 128 個字元。{register && '不收信箱，無法寄信找回密碼，請妥善保管。'}</small>
        </div>
        {onRestore && error && <p className="account-alert" role="alert">{error}</p>}
        <button className={!onRestore && google && !register ? 'btn' : 'btn btn-primary'} type="submit" disabled={busy}>
          {busy ? '處理中…' : register ? '建立帳號' : '登入'} <ArrowRight size={17} />
        </button>
      </form>
      {google && onRestore && <div className="account-alternative">
        <a className="btn" href="/auth/google" onClick={event => {
          if (busy || (hasDraft && !window.confirm('前往 Google 登入會離開此頁，未儲存的作答將遺失。確定繼續？'))) {
            event.preventDefault()
          }
        }}>使用 Google 登入</a>
        {hasDraft && <small>Google 登入會離開此頁，未儲存的作答將遺失。使用帳號密碼登入可保留本次作答。</small>}
      </div>}
    </div>
    {onRestore && <button className="flow-link" disabled={busy} onClick={() => onNavigate('ballot')}>
      {hasDraft ? '返回本次作答' : '先不登入，直接標註'}
    </button>}
  </main>
}

function SettingsPage({ user, onUser, onNavigate, hasDraft, onRestore }: AccountProps & { user: User }) {
  const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function perform(action: 'profile' | 'logout' | 'delete', form?: HTMLFormElement) {
    if (busy) return
    if (action === 'logout' && hasDraft && !window.confirm('登出會清除本機未儲存的作答。確定登出？')) return
    if (action === 'delete' && confirmation !== 'DELETE') return
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      if (action === 'profile') {
        const fields = new FormData(form)
        const { user: updated } = await api<{ user: User }>('/api/profile', {
          name: String(fields.get('name')).trim(), theme: fields.get('theme'),
        })
        onUser(updated)
        setSaved(true)
      } else {
        if (action === 'delete') await api('/api/account/delete', { confirm: confirmation })
        else await api('/api/logout', {})
        onUser(null)
        onNavigate('home')
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return <main className="flow account account-settings">
    <div className="flow-heading">
      <div>
        <h1>帳號設定</h1>
        <p>{user.provider === 'google' ? '使用 Google 登入' : '登入帳號　' + user.username}</p>
      </div>
      <button className="btn" disabled={busy} onClick={() => onNavigate('history')}><History size={17} />作答紀錄</button>
    </div>
    <form className="flow-panel account-panel account-form" method="post"
      onChange={() => setSaved(false)}
      onSubmit={event => { event.preventDefault(); void perform('profile', event.currentTarget) }}>
      <NameField key={user.name} name={user.name} />
      <div className="account-field">
        <label htmlFor="theme">顯示模式</label>
        <select id="theme" name="theme" key={user.theme} defaultValue={user.theme}>
          <option value="system">跟隨系統</option>
          <option value="light">淺色</option>
          <option value="dark">深色</option>
        </select>
      </div>
      <div className="flow-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>儲存設定</button>
        {saved && <p role="status">設定已儲存</p>}
      </div>
    </form>
    <div className="account-row">
      <p>在共用裝置上使用後，請記得登出。</p>
      <button className="btn" disabled={busy} onClick={() => void perform('logout')}><LogOut size={16} />登出</button>
    </div>
    <details className="account-danger" onToggle={event => { if (!event.currentTarget.open) setConfirmation('') }}>
      <summary>刪除帳號</summary>
      <form className="account-form" method="post" onSubmit={event => { event.preventDefault(); void perform('delete') }}>
        <p>{onRestore ? '將永久刪除這個 Lean 帳號、所有已儲存的作答紀錄和本機草稿。' :
          '將永久刪除這個 Lean 帳號、私人圖卡、作答紀錄和這個帳號提交的即時評分。舊版匿名回答需在原瀏覽器另行撤回。'}這項操作無法復原。</p>
        <div className="account-field">
          <label htmlFor="confirm-delete">請輸入 DELETE 確認</label>
          <input id="confirm-delete" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={confirmation}
            onChange={event => setConfirmation(event.currentTarget.value)} />
        </div>
        <button className="btn account-remove" disabled={busy || confirmation !== 'DELETE'} type="submit">
          <Trash2 size={16} />永久刪除帳號
        </button>
      </form>
    </details>
    {error && <p className="account-alert" role="alert">{error}</p>}
  </main>
}

const savedTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short',
})

function HistoryPage({ user, onNavigate, onRestore, hasDraft }: AccountProps & { user: User }) {
  // The archive has no live directory. Include every historical outlet.
  const MEDIA = useContext(Directory)?.media ?? ALL_MEDIA
  const [rows, setRows] = useState<Saved[]>([])
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let current = true
    setBusy(true)
    setError('')
    setNotice('讀取中…')
    api<{ rows: Saved[] }>('/api/history').then(result => {
      if (!current) return
      setRows(result.rows)
      setNotice(result.rows.length ? '共 ' + result.rows.length + ' 筆紀錄' : '還沒有儲存的作答紀錄。')
    }).catch(err => {
      if (!current) return
      setRows([])
      setNotice('')
      setError(errorMessage(err))
    }).finally(() => { if (current) setBusy(false) })
    return () => { current = false }
  }, [refresh])

  useEffect(() => {
    if (busy) return
    const update = () => { if (!document.hidden) setRefresh(n => n + 1) }
    const timer = window.setInterval(update,60000)
    document.addEventListener('visibilitychange',update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange',update)
    }
  },[busy])

  async function remove(row: Saved) {
    if (busy || !window.confirm('確定刪除這筆作答紀錄？刪除後無法復原。')) return
    setBusy(true)
    setError('')
    try {
      await api('/api/history/delete', { id: row.id })
      setRows(prev => prev.filter(item => item.id !== row.id))
      setNotice(rows.length === 1 ? '已刪除。沒有其他紀錄。' : '已刪除，剩下 ' + (rows.length - 1) + ' 筆紀錄')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const empty = !onRestore && !busy && !error && !rows.length
  const refreshButton = (
    <button className="btn" disabled={busy} onClick={() => setRefresh(value => value + 1)}>
      <RefreshCw size={16} aria-hidden />重新整理
    </button>
  )
  const settings = (
    <button className="btn" onClick={() => onNavigate('settings')}>
      <Settings size={16} aria-hidden />帳號設定
    </button>
  )
  return <main className="flow account account-history">
    {onRestore ? (
      <div className="flow-heading">
        <div>
          <h1>作答紀錄</h1>
          <p>展開查看已儲存的選項，或載入一筆紀錄繼續標註。</p>
        </div>
        <div className="flow-actions">{refreshButton}{settings}</div>
      </div>
    ) : (
      <>
        <div className="flow-heading">
          <h1>帳號與作答紀錄</h1>
          {refreshButton}
        </div>
        <ReaderProfile user={user}>{settings}</ReaderProfile>
        <ArchiveTabs />
      </>
    )}
    <div className={empty ? 'reader-empty' : undefined}>
      <p role="status">{notice}</p>
      {empty && <a className="reader-action" href="/#/withdraw">查看圖卡 <ArrowRight size={16} aria-hidden /></a>}
    </div>
    {error && <p className="account-alert" role="alert">{error}</p>}
    {!onRestore && !!rows.length && <p className="account-note">刪除私人紀錄不會撤回群體統計回答。</p>}
    {rows.length > 0 && !MEDIA.length && <DirectoryStatus/>}
    <ul className="account-records">
      {rows.map(row => {
        const archived = ALL_MEDIA.filter(item => row.answers[item.id] && !MEDIA.some(m=>m.id===item.id))
        const { answered, skipped } = summary([...MEDIA,...archived], row.answers)
        const date = savedTime.format(new Date(row.createdAt))
        return <li className="flow-panel account-panel" key={row.id}>
          <div className="account-row">
            <div>
              <small>觀察期間</small>
              <h2>{row.period}</h2>
              <small>儲存於 <time dateTime={row.createdAt}>{date}</time>（台北時間）</small>
            </div>
            <div className="flow-actions">
              {onRestore && <button className="btn" disabled={busy} onClick={() => {
                if (!hasDraft || window.confirm('載入會取代本機未儲存的作答。確定繼續？')) onRestore(row)
              }}>載入作答</button>}
              <button className="btn account-remove" disabled={busy} onClick={() => void remove(row)}>
                <Trash2 size={16} />刪除
              </button>
            </div>
          </div>
          <details>
            <summary>已答 {answered.length} 家，略過 {skipped.length} 家</summary>
            <dl>{[...answered, ...skipped].map(media =>
              <div key={media.id}>
                <dt>{media.name}{!!MEDIA.length && archived.includes(media) && '（本期名單外）'}</dt>
                <dd>{answerLabels(row.answers[media.id]).join('、') || '略過'}</dd>
              </div>)}</dl>
          </details>
        </li>
      })}
    </ul>
    {onRestore && <button className="flow-link" onClick={() => onNavigate('ballot')}>{hasDraft ? '繼續本次作答' : '開始標註'}<ArrowRight size={16} /></button>}
  </main>
}
