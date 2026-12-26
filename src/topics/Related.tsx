import { useMedia } from '../live'

// Editors verify that this outlet covered the event during the stated period.
export type RelatedLink = { mediaId: string; period: string; url: string; title: string; verified: boolean }

export function Related({ items }: { items: readonly RelatedLink[] }) {
  const { media, expired } = useMedia()
  const links = items.flatMap(({ mediaId, period, url, title, verified }) => {
    if (expired || verified !== true || !period?.trim() || !title?.trim() ||
      !/^https:\/\/tag\.observe\.tw\/eve\/[1-9]\d*\/headlines\/$/.test(url)) return []
    const outlet = media.find(item => item.id === mediaId)
    return outlet ? [{ name: outlet.name, period, url, title }] : []
  })
  return <section>
    <h3>同一事件，各家怎麼報？</h3>
    {!links.length ? <p>目前沒有可核對的同題報導。</p> : <>
      <p>新文易數的標題對照會另開分頁。媒體印象與事件看法可分開回答，連結不會帶入你的答案。</p>
      <ul>{links.map(({ name, period, url, title }, index) =>
        <li key={index}>{name}（{period}）　<a href={url} target="_blank" rel="noopener noreferrer">
          比較「{title}」的報導標題
        </a></li>)}</ul>
    </>}
  </section>
}
