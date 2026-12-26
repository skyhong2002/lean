import { useEffect, useRef, useState } from 'react'
import type { Reading as Material } from './content'
import { Blind } from './Blind'

const limit = 3
type Props = { items: readonly Material[] }

export function pickArticle(picks: number[], index: number) {
  if (picks.includes(index)) return picks.filter(i => i !== index)
  return picks.length < limit ? [...picks, index] : picks
}

// The parent supplies currentMaterials. Reset anonymous numbers when revisions change.
export function Rounds({ items }: Props) {
  const now = Date.now()
  const available = items.filter(item => item.status === 'active' && item.license?.approved === true &&
    item.license.startsAt <= now && now < item.license.expiresAt)
  if (!available.length) return <p role="status">目前沒有可供短回合閱讀的授權文章。</p>
  return <Session key={JSON.stringify(available.map(({ id, version }) => [id, version]))} items={available} />
}

function Session({ items }: Props) {
  const [picks, setPicks] = useState<number[]>([])
  const [timed, setTimed] = useState(false)
  const [step, setStep] = useState(-1)
  const [seconds, setSeconds] = useState(0)
  const startTime = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const previous = useRef(step)
  useEffect(() => {
    if (previous.current !== step) heading.current?.focus()
    previous.current = step
  }, [step])

  function start() {
    if (timed) startTime.current = performance.now()
    setStep(0)
  }

  function exit() {
    setPicks([])
    setTimed(false)
    setStep(-1)
    setSeconds(0)
    startTime.current = 0
  }

  const last = step === picks.length - 1
  function next() {
    if (last && timed) setSeconds(Math.round((performance.now() - startTime.current) / 1000))
    setStep(step + 1)
  }

  if (step < 0) return <section className="blind">
    <h3 ref={heading} tabIndex={-1}>文章短回合</h3>
    <p>依選取順序逐篇閱讀、判斷，再揭曉來源。不限時、不計分，可略過或隨時退出。退出後不保留紀錄。</p>
    <fieldset>
      <legend>選取文章（最多 {Math.min(limit, items.length)} 篇）</legend>
      <div className="blind-row">
        {items.map((_, i) => {
          const order = picks.indexOf(i)
          return <button key={i} type="button" className="btn" aria-pressed={order >= 0}
            disabled={picks.length === limit && order < 0} onClick={() => setPicks(pickArticle(picks, i))}>
            文章 {i + 1}{order >= 0 && `（第 ${order + 1} 題）`}
          </button>
        })}
      </div>
    </fieldset>
    <p><label><input type="checkbox" checked={timed} onChange={e => setTimed(e.target.checked)} /> 完成後顯示總用時</label></p>
    <button type="button" className="btn btn-primary" disabled={!picks.length} onClick={start}>開始回合（{picks.length} 篇）</button>
  </section>

  if (step === picks.length) return <section className="blind">
    <h3 ref={heading} tabIndex={-1}>回合結束，共揭曉 {step} 篇</h3>
    {timed && <p>總用時約 {seconds} 秒，含閱讀原文與停留時間。</p>}
    <div className="blind-row">
      <button type="button" className="btn btn-primary" onClick={start}>再讀一次</button>
      <button type="button" className="btn" onClick={exit}>退出回合</button>
    </div>
  </section>

  const item = items[picks[step]]
  return <section className="blind">
    <h3 ref={heading} tabIndex={-1}>第 {step + 1} 題，共 {picks.length} 題</h3>
    <button type="button" className="btn" onClick={exit}>退出回合</button>
    <Blind key={item.id + ':' + item.version} item={item} onNext={next} nextLabel={last ? '完成本回合' : '下一題'} />
  </section>
}
