// Reviewed public documents only. Use the publication date (YYYY-MM-DD)
// and include any distinct event date and scope in the context.
export type Evidence = {
  title: string
  url: string
  date: string
  kind: 'fact' | 'claim' | 'disputed' | 'correction'
  context: string
  locator: string
}

const labels = { fact: '已確認事實', claim: '當事方主張', disputed: '仍有爭議', correction: '修正紀錄' }

function usable({ title, url, date, kind, context, locator }: Evidence) {
  if (!Object.hasOwn(labels, kind) || ![title, context, locator].every(s => s?.trim())) return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    !new Date(date).toISOString().startsWith(date)) return false
  if (!/^https:\/\/[^/]/i.test(url) || /[\s\\]/.test(url)) return false
  try {
    const link = new URL(url)
    return !link.username && !link.password
  } catch { return false }
}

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
