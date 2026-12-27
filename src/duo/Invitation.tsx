import { useState } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { invite } from './duo'
import { Logo, media } from './Logo'

export default function Invitation({
  initial,
  start,
}: {
  initial: string[]
  start: (ids: string[]) => void
}) {
  const [ids, set] = useState(initial)
  const [query, filter] = useState('')
  const [message, report] = useState('')
  const url = ids.length ? location.origin + '/' + invite(ids) : ''
  const names = media.filter((m) => ids.includes(m.id)).map((m) => m.name)
  const text = '你看這幾家的報導，印象跟我一樣嗎？我們各自填，再挑想聊的交換。'
  function choose(next: string[]) {
    set(next)
    report('')
  }
  async function share(copy: boolean) {
    try {
      if (copy) {
        await navigator.clipboard.writeText(url)
        report('已複製空白名單連結。')
      } else {
        await navigator.share({ title: 'Lean · 同一份名單', text, url })
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) report('請長按下方連結，手動複製。')
    }
  }
  return (
    <>
      <h2>想跟誰聊哪幾家？</h2>
      <p>先把空白名單交給對方。連結只帶媒體代碼，彼此看不到對方的作答。私人試玩限有權限的裝置。</p>
      <input
        type="search"
        aria-label="搜尋名單"
        placeholder="搜尋名稱或簡稱"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <div className="line spread">
        <button className="pl-link" onClick={() => choose([])}>
          清空名單
        </button>
        <button className="pl-link" onClick={() => choose(media.map((m) => m.id))}>
          選全部 {media.length} 家
        </button>
      </div>
      <div className="choose">
        {media
          .filter((m) =>
            [m.name, ...m.aliases, m.id].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
          )
          .map((m) => {
            const selected = ids.includes(m.id)
            return (
              <button
                className="pl-pick"
                key={m.id}
                aria-pressed={selected}
                onClick={() => choose(selected ? ids.filter((id) => id !== m.id) : [...ids, m.id])}
              >
                <Logo media={m} size={28} />
                {m.name}
                {selected && <Check size={16} />}
              </button>
            )
          })}
      </div>
      <p className="selection">{names.join('、') || '至少選一家'}</p>
      {url && (
        <>
          <input readOnly aria-label="空白名單連結" value={url} onFocus={(e) => e.target.select()} />
          <div className="line">
            <button className="pl-link" onClick={() => share(true)}>
              <Copy size={16} />
              複製連結
            </button>
            {typeof navigator.share === 'function' && (
              <button className="pl-link" onClick={() => share(false)}>
                <Share2 size={16} />
                分享邀請
              </button>
            )}
          </div>
          <div role="status">{message}</div>
        </>
      )}
      <button disabled={!ids.length} className="pl-btn pl-main wide" onClick={() => start(ids)}>
        我來填這 {ids.length} 家
      </button>
    </>
  )
}
