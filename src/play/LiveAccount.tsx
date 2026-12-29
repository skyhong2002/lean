import { ArrowUpRight } from 'lucide-react'

const newTab = { target: '_blank', rel: 'noopener noreferrer' }

export function LiveAccount() {
  return (
    <>
      <nav className="pl-other-modes" aria-label="舊版紀錄與撤回（另開分頁）">
        <a className="pl-btn" href="/previous/#/history" {...newTab}>
          帳號與作答紀錄 <ArrowUpRight size={14} aria-hidden />
        </a>
        <a className="pl-btn" href="/previous/#/withdraw" {...newTab}>
          撤回舊版回答 <ArrowUpRight size={14} aria-hidden />
        </a>
      </nav>
      <p className="pl-muted">舊版回答不會計入新版統計。請用當時送出的瀏覽器撤回，刪除帳號不會一併撤回。</p>
    </>
  )
}
