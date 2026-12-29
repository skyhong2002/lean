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
      <p className="pl-muted">
        舊版匿名回答不計入即時統計，刪除帳號也不會撤回。請用原瀏覽器在對應玩法撤回，早期複選問卷請選「撤回舊版回答」。
      </p>
    </>
  )
}
