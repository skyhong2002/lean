import { ArrowUpRight, History, Undo2 } from 'lucide-react'
import type { User } from '../api'
import { ReaderProfile } from '../ReaderProfile'

const newTab = { target: '_blank', rel: 'noopener noreferrer' }

function HistoryLink() {
  return (
    <a className="reader-link" href="/previous/#/history" {...newTab}>
      <History size={17} aria-hidden /> 帳號與作答紀錄 <ArrowUpRight size={15} aria-hidden />
    </a>
  )
}

export function LiveProfile({ user }: { user: User }) {
  return (
    <ReaderProfile user={user}>
      <HistoryLink />
    </ReaderProfile>
  )
}

export function LiveAccount({ showHistory = true }: { showHistory?: boolean }) {
  return (
    <nav className="live-archive" aria-label="舊版紀錄與撤回（另開分頁）">
      {showHistory && <HistoryLink />}
      <a className="reader-link" href="/previous/#/withdraw" {...newTab}>
        <Undo2 size={17} aria-hidden /> 撤回舊版回答 <ArrowUpRight size={15} aria-hidden />
      </a>
      <small>須用原瀏覽器，刪除帳號不會一併撤回。</small>
    </nav>
  )
}
