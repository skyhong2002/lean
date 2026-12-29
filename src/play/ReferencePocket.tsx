import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, Sparkles } from 'lucide-react'
import type { LiveReference } from '../liveReference'
import { publicLink } from './feeds'
import { Logo, media } from './Logo'

const day = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric' })
function current(ref: LiveReference) {
  return (
    ref.expiresAt > Date.now() &&
    ref.generatedAt <= Date.now() &&
    Array.isArray(ref.sources) &&
    ref.sources.length > 0 &&
    ref.sources.every((s) => publicLink(s.url) && media.some((m) => m.id === s.mediaId))
  )
}
export function ReferencePocket({ rate }: { rate: (id: string) => void }) {
  const [references, set] = useState<LiveReference[]>([])
  useEffect(() => {
    let request: AbortController | undefined
    async function read() {
      request?.abort()
      if (document.hidden) return set([])
      const controller = new AbortController()
      request = controller
      try {
        const result = await fetch('/api/live/reference', {
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
        })
        if (!result.ok) throw Error()
        const { references }: { references: LiveReference[] } = await result.json()
        if (!controller.signal.aborted) set(references.filter(current))
      } catch {
        if (!controller.signal.aborted) set([])
      }
    }
    void read()
    const timer = setInterval(read, 60000)
    document.addEventListener('visibilitychange', read)
    return () => {
      request?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [])
  useEffect(() => {
    if (!references.length) return
    const until = Math.min(...references.map((r) => r.expiresAt))
    const timer = setTimeout(
      () => set((list) => list.filter(current)),
      Math.min(until - Date.now(), 2147483647),
    )
    return () => clearTimeout(timer)
  }, [references])
  if (!references.length) return null
  return (
    <section className="dh-ai" aria-label="AI 全文參考">
      <h2>
        <Sparkles size={18} aria-hidden />
        AI 全文參考 <small>只看單篇，不計入讀者評分</small>
      </h2>
      {references.map((ref) => (
        <details key={ref.generatedAt + ref.topic}>
          <summary>
            <span className="dh-topic">
              {ref.topic}
              <small>
                {ref.sources.length} 篇中，{ref.sources.filter((s) => s.headlineTone !== s.tone).length}{' '}
                篇的標題與全文判讀不同
              </small>
            </span>
            <span className="dh-outlets" aria-hidden>
              {ref.sources.slice(0, 5).map((s) => (
                <Logo key={s.articleId} media={media.find((m) => m.id === s.mediaId)!} size={24} />
              ))}
            </span>
            <ChevronDown size={16} />
          </summary>
          <p>分析對象　{ref.target}</p>
          <small>
            {day.format(ref.start)} – {day.format(ref.end - 1)} 選材 · {day.format(ref.generatedAt)} 由{' '}
            {ref.model} 判讀，可能有誤。
          </small>
          {ref.sources.map((s) => {
            const item = media.find((m) => m.id === s.mediaId)!
            return (
              <article key={s.articleId}>
                <div className="pl-row">
                  <Logo media={item} size={24} />
                  <b>{item.name}</b>
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {day.format(s.publishedAt)} 原文 <ArrowUpRight size={14} />
                  </a>
                </div>
                <div>
                  標題 {s.headlineTone}　<strong>全文 {s.tone}</strong>
                </div>
                {s.note && <p>{s.note}</p>}
                <button className="pl-link" onClick={() => rate(item.id)}>
                  評這家媒體 <ArrowUpRight size={16} />
                </button>
              </article>
            )
          })}
        </details>
      ))}
    </section>
  )
}
