import { useEffect, useReducer, useRef } from 'react'
import type { Reading as Material } from './content'
import { OPTIONS, toggleChoice, type Choice } from '../model'
import './blind.css'

const options = OPTIONS.filter(({ id }) => id !== 'varies' && id !== 'unfamiliar' && id !== 'skip')
  .map(({ id, label }) => ({ id, label: id === 'unsure' ? '無法判斷' : label }))

function describe(choices: readonly Choice[]) {
  return choices.includes('skip') ? '略過' : options.filter(o => choices.includes(o.id)).map(o => o.label).join('、')
}

type Round = { original: readonly Choice[] | null; choices: readonly Choice[] }

export function answerRound(round: Round, action: typeof options[number]['id'] | 'skip' | 'reveal' | 'clear'): Round {
  if (action === 'clear') return { ...round, choices: [] }
  if (action === 'reveal' || action === 'skip') {
    if (round.original || (action === 'reveal' && !round.choices.length)) return round
    return { original: action === 'skip' ? ['skip'] : round.choices, choices: [] }
  }
  return { ...round, choices: toggleChoice(round.choices, action) }
}

function mask(text: string, item: Material) {
  const domain = new URL(item.url).hostname.replace(/^www\./, '')
  const hints = [domain, item.source.trim()].map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text.replace(/(?:https?:\/\/|www\.)[^\s，。！？、；」）]+/gi, '〔連結〕')
    .replace(new RegExp(hints.join('|'), 'gi'), '〔來源〕')
}

// The parent selects a reviewed revision via currentMaterials and keys the round by id and version.
export function Blind({ item, onNext, nextLabel = '下一題' }: {
  item: Material; onNext?: () => void; nextLabel?: string
}) {
  const [{ original, choices }, dispatch] = useReducer(answerRound, { original: null, choices: [] })
  const source = useRef<HTMLHeadingElement>(null)
  useEffect(() => { source.current?.focus() }, [original])

  const now = Date.now()
  if (item.status !== 'active' || item.license?.approved !== true ||
    !(item.license.startsAt <= now && now < item.license.expiresAt)) {
    return <p role="status">這篇文章目前無法提供盲測。</p>
  }

  return <article className="blind">
    <p className="blind-note">只看這段文字，沒有標準答案。回答只留在這一題，不會上傳。</p>
    {!original && <p className="blind-note">揭曉前會遮住已知的來源名稱與連結，但用字、背景仍可能透露來源。瀏覽器開發者工具也能查看來源資料。</p>}
    <p>{original ? item.context : mask(item.context, item)}</p>
    <blockquote>{original ? item.excerpt : mask(item.excerpt, item)}</blockquote>
    {original && <section>
      <h3 ref={source} tabIndex={-1}>來源揭曉：{item.source}</h3>
      <a href={item.url} target="_blank" rel="noopener noreferrer">閱讀原文（另開新分頁）</a>
      <p><strong>盲測時的選擇：{describe(original)}</strong></p>
    </section>}
    <fieldset>
      <legend>{original ? '揭曉後的判斷（選填）' : '這段文字呈現哪些政治傾向？'}</legend>
      <p className="blind-note">{original && '改答會另外顯示，不會覆蓋盲測時的選擇。'}方向可複選。選「看不出明顯傾向」或「無法判斷」會取代其他選擇。</p>
      <div className="blind-row">
        {options.map(({ id, label }) => <button type="button" className="btn" key={id}
          aria-pressed={choices.includes(id)} onClick={() => dispatch(id)}>
          {label}
        </button>)}
      </div>
      <p role="status">{original ? '揭曉後' : '目前'}：{describe(choices) || (original ? '未改答' : '尚未選擇')}</p>
    </fieldset>
    <div className="blind-row">
      {original ? <>
        <button type="button" className="btn" disabled={!choices.length} onClick={() => dispatch('clear')}>清除改答</button>
        {onNext && <button type="button" className="btn btn-primary" onClick={onNext}>{nextLabel}</button>}
      </> : <>
        <button type="button" className="btn" onClick={() => dispatch('skip')}>略過並揭曉</button>
        <button type="button" className="btn btn-primary" disabled={!choices.length} onClick={() => dispatch('reveal')}>確認並揭曉來源</button>
      </>}
    </div>
  </article>
}
