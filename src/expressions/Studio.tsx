import { useEffect, useState } from 'react'
import { PencilLine } from 'lucide-react'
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
import { useMediaList } from './useMediaList'
import type { ActivityProps, Expression, Values } from './types'
import './studio.css'

const modes = [favorite,recommend,support,alignment,person]
const tabs = [...modes,{id:'tiers',title:'推薦分層'},{id:'matrix',title:'偏好對照'}]

function toggle(values:Values, id:string, choice:string) {
  const next = {...values}
  if (next[id]===choice) delete next[id]
  else next[id]=choice
  return next
}

type StudioProps = { initial?:string; onMedia?:(id:string)=>void }

function Choices({mode,values,media,period,onChange,target,onMedia}:ActivityProps & StudioProps & {mode:Expression;target:string}) {
  const [included,setIncluded] = useState<string[]>([])
  const [copied,setCopied] = useState('')
  const {visible,controls} = useMediaList(media,8)
  const lines = media.map(item => ({...item,text:mode.format(item.name,values[item.id],target)})).filter(item=>item.text)
  const selected = lines.filter(item=>included.includes(item.id))
  const text = [mode.title,period,...selected.map(item=>item.text),'個人觀察與表態，不代表 Lean 或政黨立場。'].join('\n')
  return <>
    {controls}
    <div className="studio-grid">
      {visible.map(item => <div key={item.id} className="studio-item">
        <fieldset disabled={!!mode.targetLabel && !target.trim()}>
          <legend><MediaMark media={item}/> {item.name}</legend>
          {mode.choices.map(choice => <button key={choice.id} type="button" className="btn" aria-pressed={values[item.id]===choice.id}
            onClick={()=>{
              setIncluded(ids=>ids.filter(id=>id!==item.id))
              setCopied('')
              onChange(toggle(values,item.id,choice.id))
            }}>{choice.label}</button>)}
        </fieldset>
        {onMedia && <button className="flow-link" type="button" onClick={()=>onMedia(item.id)}>
          <PencilLine size={15} aria-hidden="true"/>標註媒體立場<span className="sr-only">，{item.name}</span>
        </button>}
      </div>)}
    </div>
    <section className="flow-panel studio-output">
      <h2>{mode.title} · 個人總覽{media.length > 8 && '（所有媒體）'}</h2>
      <p>勾選後才會加入分享文字。再次點選原選項即可清除。</p>
      {!lines.length && <p>目前沒有可分享的回答。</p>}
      {lines.map(item=><label key={item.id}><input type="checkbox" checked={included.includes(item.id)}
        onChange={e=>{setCopied('');setIncluded(e.target.checked ? [...included,item.id] : included.filter(id=>id!==item.id))}}/> {item.text}</label>)}
      {!!selected.length && <>
        <textarea aria-label="分享文字預覽" readOnly rows={Math.min(selected.length+3,10)} value={text}/>
        <button className="btn" onClick={async()=>{
          try {await navigator.clipboard.writeText(text); setCopied('已複製')}
          catch {setCopied('請選取上方文字自行複製。')}
        }}>複製已勾選的文字</button> <span role="status">{copied}</span>
      </>}
    </section>
  </>
}

export function Studio({initial = favorite.id,onMedia}:StudioProps) {
  const {media} = useMedia()
  const [period] = useState(()=>observationPeriod())
  const start = tabs.find(tab=>tab.id===initial)?.id ?? favorite.id
  const [active,setActive] = useState(start)
  useEffect(()=>setActive(start),[start])
  const [data,setData] = useState<Record<string,Values>>({})
  const [target,setTarget] = useState('')
  const mode = modes.find(item=>item.id===active)
  const values = data[active] ?? {}
  const onChange = (next:Values) => setData({...data,[active]:next})
  const annotate = onMedia && ((id:string)=>{
    const changed = target.trim() || Object.values(data).some(values=>Object.keys(values).length)
    if (!changed || window.confirm('前往標註會清除這裡的偏好、分層與人物回答。若需要留存，請先取消並匯出。確定前往？')) onMedia(id)
  })
  const props = {period,media,values,onChange}
  return <main className="flow studio">
    <h1>我的媒體清單</h1>
    <p>{period}　每個問題分開作答。清單只留在本頁，離開清單就會清除。需要留存請先匯出。</p>
    <div className="flow-actions">
      {tabs.map(m=>
        <button className="btn" type="button" key={m.id} aria-pressed={active===m.id} onClick={()=>setActive(m.id)}>{m.title}</button>)}
    </div>
    {!media.length ? <DirectoryStatus/> : mode ? <>
      <h2>{mode.question}</h2>
      <p>{mode.description}</p>
      {mode.targetLabel && <label>{mode.targetLabel} <input type="text" maxLength={40} autoComplete="off" value={target}
        onChange={event=>{setTarget(event.target.value);onChange({})}}/> 變更姓名會清空這一題。</label>}
      <Choices key={active+target} {...props} mode={mode} target={target} onMedia={annotate}/>
      {active===support.id && <Badge {...props}/>}
    </> : active==='tiers' ? <Tiers {...props}/> :
      <Matrix media={media} recommend={data.recommend ?? {}} alignment={data.alignment ?? {}} onMedia={annotate}
        onAnswer={(question,id,choice)=>setData(prev=>({...prev,[question]:toggle(prev[question] ?? {},id,choice)}))}/>}
  </main>
}
