import { useState } from 'react'
import { normalizeLink } from '../insights/links'

// The editor verifies the source and shared premise before supplying a set.
export type Statement = {
  speaker: string
  claim: string
  context: string
  url: string
  date: string
  premise: string
}

type Props = { items: readonly Statement[] }

function comparable(items: readonly Statement[]) {
  return items.length >= 2 && new Set(items.map(item => item.speaker?.trim())).size === items.length &&
    items.every(({ speaker, claim, context, url, date, premise }) =>
      [speaker, claim, context, premise].every(text => text?.trim()) && premise === items[0].premise &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date) && url)
}

export function Statements({ items }: Props) {
  const sources = items.map(item => ({ ...item, url: normalizeLink(item.url) ?? '' }))
  return <section style={{ overflowWrap: 'anywhere' }}>
    <h2>比較不同人物的說法</h2>
    {comparable(sources)
      ? <Comparison key={JSON.stringify(sources)} items={sources} />
      : <p>目前沒有足夠的來源可在相同前提下比較說法。</p>}
  </section>
}

function Comparison({ items }: Props) {
  const [first, setFirst] = useState(() => Math.floor(Math.random() * items.length))
  const [choice, setChoice] = useState('')
  const ordered = [...items.slice(first), ...items.slice(0, first)]

  function option(label: string, item?: Statement) {
    const answer = item ? `${label}${item.speaker}的主張「${item.claim}」` : label
    return <button type="button" className="btn" aria-pressed={choice === answer}
      onClick={() => setChoice(answer)}>
      {label}{item && <span className="sr-only">{item.speaker}這次的主張</span>}
    </button>
  }

  return <>
    <p><strong>共同前提</strong>　{items[0].premise}</p>
    <p>你較認同哪一項主張？請選一項。回答只留在這一頁，不會上傳，也不代表長期支持某個人。</p>
    <button type="button" className="btn" onClick={() => setFirst(i => (i + 1) % items.length)}>輪換順序</button>
    <span className="sr-only" aria-live="polite">目前順序是{ordered.map(item => item.speaker).join('、')}</span>
    <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 17rem), 1fr))' }}>
      {ordered.map(item => <article key={item.speaker}>
        <h3>{item.speaker}</h3>
        <time dateTime={item.date}>{item.date}</time>　<a href={item.url}
          target="_blank" rel="noopener noreferrer">查看{item.speaker}的原始資料（另開分頁）</a>
        <p>{item.context}</p>
        <p><strong>主張</strong>　{item.claim}</p>
        {option('較認同', item)} {option('部分認同', item)}
      </article>)}
    </div>
    <p>{option('都不認同')} {option('資訊不足')} <button type="button" className="btn"
      disabled={!choice} onClick={() => setChoice('')}>清除選擇</button></p>
    <p role="status">{choice ? '這次的選擇：' + choice : '尚未選擇'}</p>
  </>
}
