import { useRef, useState } from 'react'
import { normalizeLink } from '../insights/links'
import './blind.css'

export type QuizItem = {
  prompt: string
  options: string[]
  correct: number // Zero-based option index.
  url: string
  explanation: string
  approved: boolean
  disputed: boolean
}

export function validQuiz(item: QuizItem): boolean {
  if (item?.approved !== true || item.disputed !== false) return false
  const { prompt, options, correct, url, explanation } = item
  return Array.isArray(options) && options.length >= 2 &&
    [prompt, explanation, ...options].every(value => typeof value === 'string' && value.trim()) &&
    new Set(options.map(option => option.trim())).size === options.length &&
    Number.isInteger(correct) && correct >= 0 && correct < options.length &&
    typeof url === 'string' && normalizeLink(url) !== null
}

function Question({ item }: { item: QuizItem }) {
  const [answer, setAnswer] = useState<number | 'skip' | null>(null)
  return <fieldset>
    <legend>{item.prompt}</legend>
    <div className="blind-row">
      {item.options.map((option, index) =>
        <button key={index} type="button" className="btn" aria-pressed={answer === index}
          onClick={() => setAnswer(index)}>{option}</button>)}
      <button type="button" className="btn" aria-pressed={answer === 'skip'}
        onClick={() => setAnswer('skip')}>略過並看解釋</button>
    </div>
    <div role="status">
      {answer !== null && <>
        <p>{answer === 'skip' ? '已略過。' : answer === item.correct ? '答對了。' : `你選了「${item.options[answer]}」。`}
          <strong>文件中的答案是「{item.options[item.correct]}」。</strong></p>
        <p>{item.explanation} <a href={normalizeLink(item.url)!} target="_blank"
          rel="noopener noreferrer">查看原始文件（另開分頁）</a></p>
      </>}
    </div>
  </fieldset>
}

export function Quiz({ items }: { items: readonly QuizItem[] }) {
  const panel = useRef<HTMLDetailsElement>(null)
  function close() {
    if (!panel.current) return
    panel.current.open = false
    panel.current.querySelector('summary')?.focus()
  }
  const questions = items.filter(validQuiz)
  if (!questions.length) return <p>目前沒有經核對的理解測驗題目，可直接表態。</p>
  return <details ref={panel} className="blind">
    <summary>事實理解測驗（選填，共 {questions.length} 題）</summary>
    <p>可略過測驗直接表態。選答或略過單題即可查看依據。答案只留在本頁，不會上傳，也不影響表態或票數。</p>
    <div style={{ display: 'grid', gap: 16 }}>
      {questions.map((item, index) => <Question key={index + JSON.stringify(item)} item={item} />)}
      <button type="button" className="btn" onClick={close}>收起測驗</button>
    </div>
  </details>
}
