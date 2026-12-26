import { useId, useLayoutEffect, useRef, useState } from 'react'
import { supportStance } from './support.ts'
import type { ActivityProps } from './types.ts'

type Props = Omit<ActivityProps, 'onChange'>
type Choice = { id: string; name: string; stance: '我支持' | '我反對' }
const note = '個人表態，不代表 Lean 立場'

export function badgeChoices(media: Props['media'], values: Props['values']): Choice[] {
  const choices: Choice[] = []
  for (const { id, name } of media) {
    const stance = supportStance(values[id])
    if (stance && name.trim()) choices.push({ id, name: name.trim(), stance })
  }
  return choices
}

type Artwork = Pick<Choice, 'name' | 'stance'> & { period: string }

export function drawBadge(canvas: HTMLCanvasElement, { name, stance, period }: Artwork) {
  canvas.width = canvas.height = 800
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('無法產生識別圖')
  const ink = '#18181b'
  const accent = '#c2410c'
  const family = '"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", sans-serif'
  ctx.fillStyle = '#fff7ed'
  ctx.fillRect(0, 0, 800, 800)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = ink
  ctx.font = `600 42px ${family}`
  ctx.fillText(period, 400, 85, 700)

  // Speech bubble and tail, drawn locally without brand artwork.
  ctx.fillStyle = stance === '我支持' ? accent : ink
  ctx.beginPath()
  ctx.roundRect(48, 158, 704, 414, 68)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(165, 570)
  ctx.lineTo(146, 650)
  ctx.lineTo(293, 570)
  ctx.fill()

  ctx.fillStyle = '#fff'
  ctx.font = `700 84px ${family}`
  ctx.fillText(stance, 400, 284)
  ctx.font = `900 126px ${family}`
  ctx.fillText(name, 400, 436, 630)
  ctx.fillStyle = ink
  ctx.font = `600 46px ${family}`
  ctx.fillText(note, 400, 721, 700)
}

function Preview({ name, stance, period }: Artwork) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const text = [period, stance + name, note].join('。')

  useLayoutEffect(() => {
    let active = true
    let href = ''
    const target = canvas.current!
    try {
      drawBadge(target, { name, stance, period })
      target.toBlob(blob => {
        if (!active) return
        if (!blob) return setFailed(true)
        try {
          href = URL.createObjectURL(blob)
          setUrl(href)
        } catch {
          setFailed(true)
        }
      }, 'image/png')
    } catch {
      setFailed(true)
    }
    return () => {
      active = false
      if (href) URL.revokeObjectURL(href)
    }
  }, [name, stance, period])

  return (
    <>
      <canvas ref={canvas} role="img" aria-label={text} hidden={failed} />
      {failed && <p role="alert">無法產生識別圖。文字版為「{text}」。</p>}
      {url && <div className="flow-actions">
        <a className="btn btn-primary" href={url} download="lean-badge.png">下載識別圖（PNG）</a>
      </div>}
    </>
  )
}

export function Badge({ media, period, values }: Props) {
  const group = useId()
  const [selected, setSelected] = useState('')
  const choices = badgeChoices(media, values)
  // An edited stance, outlet name or period requires a fresh selection.
  const keyFor = (choice: Choice) => JSON.stringify([period, choice])
  const choice = choices.find(item => keyFor(item) === selected)
  if (!period.trim()) return <p className="flow-panel empty-message">缺少表態期間，暫時無法製作識別圖。</p>
  if (!choices.length) {
    return <p className="flow-panel empty-message">尚無可製圖的回答。請先到「支持或反對」表態，保留與略過不會列入。</p>
  }

  return (
    <div className="share-grid">
      <div className="flow-panel pick-list" role="radiogroup" aria-labelledby={group}>
        <div className="pick-head"><h2 id={group}>選一家媒體製作識別圖</h2></div>
        {choices.map(item => (
          <label key={item.id}>
            <input type="radio" name={group} checked={choice === item}
              onChange={() => setSelected(keyFor(item))} />
            <span>{item.name}</span><small>{item.stance}</small>
          </label>
        ))}
      </div>
      <section className="share-preview" aria-label="個人識別圖預覽" aria-live="polite" style={{ maxWidth: 360 }}>
        {choice
          ? <Preview key={selected} name={choice.name} stance={choice.stance} period={period} />
          : <p className="preview-empty">選取後即可預覽。只會放入你選的這一項。</p>}
        <p>識別圖在你的裝置上製作，不會自動發布。</p>
        {choice && <button type="button" className="flow-link" onClick={() => setSelected('')}>取消選取</button>}
      </section>
    </div>
  )
}
