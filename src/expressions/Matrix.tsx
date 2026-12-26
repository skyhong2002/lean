import { useState } from 'react'
import type { Media } from '../model.ts'
import { MediaMark } from '../art/MediaMark'
import { alignment as views } from './alignment.ts'
import { recommend as recommendations } from './recommend.ts'
import type { Values } from './types.ts'
import './matrix.css'

type Props = {
  media: readonly Media[]
  recommend: Values
  alignment: Values
  onAnswer?: (question: string, mediaId: string, choice: string) => void
  onMedia?: (id: string) => void
}
const missing = { id: '', label: '未回答' }

export function Matrix({ media, recommend, alignment, onAnswer, onMedia }: Props) {
  const [list, setList] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches)
  const [id, setId] = useState('')
  const items = media.flatMap(({ id, name }) => {
    const row = recommendations.choices.find(choice => choice.id === recommend[id]) ?? missing
    const column = views.choices.find(choice => choice.id === alignment[id]) ?? missing
    return row === missing && column === missing ? [] : [{ id, name, row, column }]
  })

  if (!media.length) return <p className="flow-panel empty-message">目前沒有可對照的媒體名單。</p>
  const current = media.find(m => m.id === id) ?? media[0]

  const rows = [...recommendations.choices, missing].filter(row => items.some(item => item.row === row))
  const columns = [...views.choices, missing].filter(column => items.some(item => item.column === column))

  return (
    <div className="expression-matrix">
      <p>每家媒體只列一次，對照你是否願意推薦給朋友，以及報導呈現的觀點和你的看法是否接近。分類沒有高低之分，不能用來評定媒體或推算你的政治立場。</p>
      {onAnswer && <div className="flow-panel matrix-editor">
        <label><MediaMark media={current}/> 選擇媒體
          <select value={current.id} onChange={e => setId(e.target.value)}>
            {media.map(m => <option value={m.id} key={m.id}>{m.name} · 已答 {Number(!!recommend[m.id]) + Number(!!alignment[m.id])} / 2 題</option>)}
          </select>
        </label>
        {onMedia && <button type="button" className="flow-link" onClick={()=>onMedia(current.id)}>標註{current.name}的立場</button>}
        {([ [recommendations,recommend], [views,alignment] ] as const).map(([mode,values])=>{
          return <fieldset key={mode.id}>
            <legend>{mode.question}</legend>
            {mode.choices.map(choice => <button type="button" className="btn" key={choice.id}
              aria-pressed={values[current.id]===choice.id} onClick={()=>onAnswer(mode.id,current.id,choice.id)}>
              {choice.label}
            </button>)}
          </fieldset>
        })}
        <p>與推薦和觀點清單同步，點已選項目可清除。</p>
      </div>}
      {!items.length ? <p className="flow-panel empty-message">
        尚無可對照的回答。{onAnswer ? '選擇上方任一選項即可開始。' : `請先到「${recommendations.title}」或「${views.title}」回答。`}
      </p> : <>
      <div className="flow-actions">
        <button type="button" className="btn" aria-pressed={!list} onClick={() => setList(false)}>交叉表</button>
        <button type="button" className="btn" aria-pressed={list} onClick={() => setList(true)}>文字清單</button>
      </div>
      {list ? (
        <ul className="flow-panel">
          {items.map(({ id, name, row, column }) => (
            <li key={id}><strong>{name}</strong>｜推薦意願：{row.label}、觀點與我：{column.label}</li>
          ))}
        </ul>
      ) : (
        <div className="matrix-scroll" role="region" aria-label="推薦意願與觀點對照" tabIndex={0}>
          <table>
            <caption>左側是推薦意願，上方是觀點與我的關係。「—」表示沒有符合的媒體。</caption>
            <thead><tr>
              <th scope="col">推薦意願</th>
              {columns.map(column => <th key={column.id} scope="col">{column.label}</th>)}
            </tr></thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  {columns.map(column => {
                    const names = items.filter(item => item.row === row && item.column === column)
                    return <td key={column.id}>{names.map(item => item.name).join('、') || '—'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>只答一題時，另一題標為「未回答」。兩題都沒回答的媒體共 {media.length - items.length} 家，未列入。</p>
      </>}
    </div>
  )
}
