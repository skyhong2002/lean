import { labels, usable, type Evidence } from './evidence'
export type { Evidence } from './evidence'

export function Background({ items }: { items: readonly Evidence[] }) {
  const timeline = items.filter(usable).sort((a, b) => a.date.localeCompare(b.date))
  return <details className="topic-background">
    <summary>事件背景、原始文件與修正紀錄</summary>
    {!timeline.length ? <p>目前沒有可供核對的背景資料。</p> : <>
      <p>依文件發布日期排列。原文會另開分頁，關閉後可回到這裡繼續作答。</p>
      {timeline.length < items.length && <p>部分資料不完整，暫不列出。</p>}
      <ol>
        {timeline.map(({ date, kind, context, url, title, locator }, index) =>
          <li key={index}>
            <time dateTime={date}>{date}</time>　<strong>{labels[kind]}</strong>
            <p>{context}</p>
            <a href={url} target="_blank" rel="noopener noreferrer">{title}（{locator}）</a>
          </li>)}
      </ol>
    </>}
  </details>
}
