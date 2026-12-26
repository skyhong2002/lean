import { useState } from 'react'
import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'
import { observationPeriod } from '../model'
import { favorite } from './favorite'
import { recommend } from './recommend'
import { support } from './support'
import { alignment } from './alignment'
import { person } from './person'
import { Matrix } from './Matrix'
import { Badge } from './Badge'
import { Tiers } from './Tiers'
import type { ActivityProps, Expression, Values } from './types'
import './studio.css'

const modes = [favorite,recommend,support,alignment,person]

function Choices({mode,values,media,period,onChange,target}:ActivityProps & {mode:Expression;target:string}) {
  const [included,setIncluded] = useState<string[]>([])
  const [copied,setCopied] = useState('')
  const lines = media.map(item => ({...item,text:mode.format(item.name,values[item.id],target)})).filter(item=>item.text)
  const selected = lines.filter(item=>included.includes(item.id))
  const text = [mode.title,period,...selected.map(item=>item.text),'個人觀察與表態，不代表 Lean 或政黨立場。'].join('\n')
  return <>
    <div className="studio-grid">
      {media.map(item => <fieldset key={item.id} disabled={!!mode.targetLabel && !target.trim()}>
        <legend><MediaMark media={item}/> {item.name}</legend>
        {mode.choices.map(choice => <button key={choice.id} type="button" className="btn" aria-pressed={values[item.id]===choice.id}
          onClick={()=>{
            setIncluded(ids=>ids.filter(id=>id!==item.id))
            setCopied('')
            const next = {...values}
            if (next[item.id]===choice.id) delete next[item.id]
            else next[item.id]=choice.id
            onChange(next)
          }}>{choice.label}</button>)}
      </fieldset>)}
    </div>
    <section className="flow-panel studio-output">
      <h2>{mode.title} · 個人總覽</h2>
      <p>勾選後才會加入分享文字。再次點選原選項即可清除。</p>
      {!lines.length && <p>目前沒有可分享的回答。</p>}
      {lines.map(item=><label key={item.id}><input type="checkbox" checked={included.includes(item.id)}
        onChange={e=>{setCopied('');setIncluded(e.target.checked ? [...included,item.id] : included.filter(id=>id!==item.id))}}/> {item.text}</label>)}
      {!!selected.length && <>
        <textarea aria-label="分享文字預覽" readOnly rows={selected.length+3} value={text}/>
        <button className="btn" onClick={async()=>{
          try {await navigator.clipboard.writeText(text); setCopied('已複製')}
          catch {setCopied('請選取上方文字自行複製。')}
        }}>複製已勾選的文字</button> <span role="status">{copied}</span>
      </>}
    </section>
  </>
}

export function Studio() {
  const {media} = useMedia()
  const [period] = useState(()=>observationPeriod())
  const [active,setActive] = useState(favorite.id)
  const [data,setData] = useState<Record<string,Values>>({})
  const [target,setTarget] = useState('')
  const mode = modes.find(item=>item.id===active)
  const values = data[active] ?? {}
  const onChange = (next:Values) => setData({...data,[active]:next})
  const props = {period,media,values,onChange}
  return <main className="flow studio">
    <h1>我的媒體清單</h1>
    <p>{period}　每個問題分開作答。清單只留在本頁，離開清單就會清除。需要留存請先匯出。</p>
    <div className="flow-actions">
      {[...modes,{id:'tiers',title:'推薦分層'},{id:'matrix',title:'偏好對照'}].map(m=>
        <button className="btn" type="button" key={m.id} aria-pressed={active===m.id} onClick={()=>setActive(m.id)}>{m.title}</button>)}
    </div>
    {!media.length ? <DirectoryStatus/> : mode ? <>
      <h2>{mode.question}</h2>
      <p>{mode.description}</p>
      {mode.targetLabel && <label>{mode.targetLabel} <input type="text" maxLength={40} autoComplete="off" value={target}
        onChange={event=>{setTarget(event.target.value);onChange({})}}/> 變更姓名會清空這一題。</label>}
      <Choices key={active+target} {...props} mode={mode} target={target}/>
      {active===support.id && <Badge {...props}/>}
    </> : active==='tiers' ? <Tiers {...props}/> : <Matrix media={media} recommend={data.recommend ?? {}} alignment={data.alignment ?? {}}/>}
  </main>
}
