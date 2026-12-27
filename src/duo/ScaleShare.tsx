import { useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import type { Media } from '../model'
import { compare } from './duo'
import { labels, type Ratings } from './scale'
import { scalePoster, scaleText } from './scalePoster'
import './ScaleShare.css'

function Compare({ ratings, period, media }: Pick<Props, 'ratings' | 'period' | 'media'>) {
  const [pasted, paste] = useState('')
  const other = compare(pasted, media, ratings)
  const compared = other?.matches
  return (
    <details className="pl-detail">
      <summary>貼朋友的文字卡，比較不同看法</summary>
      <textarea
        aria-label="朋友的量尺文字卡"
        maxLength={8000}
        rows={4}
        value={pasted}
        placeholder="貼上朋友自選的完整文字卡，只在這裡比對"
        onChange={(e) => paste(e.target.value)}
      />
      {pasted && !other && (
        <p role="status">請貼上同一份名單內的 Lean 五段量尺文字卡，保留日期、開頭和結尾。</p>
      )}
      {compared &&
        (compared.length ? (
          <>
            <p>
              我　{period}
              <br />
              朋友　{other?.period}
              <br />
              兩人都填了 {compared.length} 家，差異大的排在前面。
            </p>
            <p className="prompt">
              先聊{compared[0].name}。
              {compared[0].distance ? '哪一則報導讓我們的印象不同？' : '我們選了同一格，想到的是同一件事嗎？'}
            </p>
            <div className="sp-pair">
              <b>媒體</b>
              <b>我</b>
              <b>朋友</b>
            </div>
            {compared.map((row) => (
              <div key={row.id} className="sp-pair">
                <strong>{row.name}</strong>
                <span>{labels[row.mine]}</span>
                <span>{labels[row.point]}</span>
              </div>
            ))}
          </>
        ) : (
          <p>還沒有兩人都填過的媒體。</p>
        ))}
    </details>
  )
}

type Props = {
  ratings: Ratings
  period: string
  media: readonly Media[]
  ready: boolean
  selection: string[]
  retain: (ids: string[]) => void
  close: () => void
}

export default function ScaleShare({ ratings, period, media, ready, selection, retain, close }: Props) {
  const [manual, show] = useState(false)
  const [error, fail] = useState(false)
  const [status, report] = useState('')
  const answered = media.flatMap(({ id, name }) => {
    const point = ratings[id]
    return typeof point === 'number' ? [{ id, name, point }] : []
  })
  const rows = answered.filter((r) => selection.includes(r.id))
  const chosen = rows.map((r) => r.id)
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = scaleText(rows, period)
  const fileName = 'Lean-我眼中的媒體.png'
  useLayoutEffect(() => {
    if (!canvas.current || !rows.length) return
    try {
      scalePoster(canvas.current, rows, period)
      fail(false)
    } catch {
      fail(true)
      show(true)
    }
  }, [ratings, period, selection])
  function choose(ids: string[]) {
    retain(ids)
    show(false)
    report('')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      report('已複製文字卡，可以和朋友交換。')
    } catch {
      report('請長按文字卡，選取全部後複製。')
    }
  }
  function download() {
    try {
      const a = document.createElement('a')
      a.href = canvas.current!.toDataURL('image/png')
      if (!a.href.startsWith('data:image/png')) throw Error()
      a.download = fileName
      a.click()
      report('若沒有下載，請在本機瀏覽器開啟試玩檔再試。')
    } catch {
      report('無法下載圖片，請改用文字卡。')
    }
  }
  function share() {
    const current = canvas.current
    if (!current?.toBlob || !navigator.share) return report('此處無法直接分享，請先下載圖片。')
    current.toBlob(async (blob) => {
      if (!current.isConnected || canvas.current !== current) return
      if (!blob) return report('無法匯出圖片，請改用文字卡。')
      try {
        const files = [new File([blob], fileName, { type: 'image/png' })]
        if (!navigator.canShare?.({ files })) return report('此處無法直接分享，請先下載圖片。')
        await navigator.share({ files, title: '我眼中的媒體', text: '換你了，哪一家跟我看法最不同？' })
      } catch (e) {
        if (!(e instanceof Error && e.name === 'AbortError')) report('無法直接分享，請先下載圖片。')
      }
    })
  }
  return (
    <section className="sp-sheet">
      {ready && answered.length > 0 && <Compare media={media} ratings={ratings} period={period} />}
      {answered.length > 0 && (
        <details open className="pl-detail">
          <summary>
            選擇分享內容（{rows.length} / {answered.length} 家）
          </summary>
          <div className="pl-row">
            <button className="pl-link" onClick={() => choose([])}>
              全部取消
            </button>
            <button className="pl-link" onClick={() => choose(answered.map((m) => m.id))}>
              全選已填
            </button>
          </div>
          <div className="sp-select">
            {answered.map(({ id, name, point }) => (
              <button
                key={id}
                className="pl-pick"
                aria-pressed={chosen.includes(id)}
                onClick={() => choose(chosen.includes(id) ? chosen.filter((i) => i !== id) : [...chosen, id])}
              >
                <span className="sp-check">{chosen.includes(id) && <Check size={14} />}</span>
                {name}
                <small>{labels[point]}</small>
              </button>
            ))}
          </div>
        </details>
      )}
      {rows.length ? (
        <>
          <p className="pl-muted">
            圖片與文字卡都只含勾選的媒體和你的觀察。未填、略過與朋友的答案不會放進去。
          </p>
          {error && <p>這台裝置無法繪製圖片，請改用文字卡。</p>}
          <div className="sp-preview" hidden={error}>
            <canvas key={text} className="pl-canvas" role="img" aria-label={text} ref={canvas} />
          </div>
          {!error && (
            <>
              {rows.length > 6 && <small>上下捲動看完整長圖</small>}
              <div className="pl-row pl-buttons">
                <button className="pl-btn" onClick={download}>
                  <Download size={17} />
                  下載圖片
                </button>
                <button className="pl-btn pl-main" onClick={share}>
                  <Share2 size={17} />
                  分享圖片
                </button>
              </div>
            </>
          )}
          <button className="pl-link" aria-expanded={manual} onClick={() => show(!manual)}>
            {manual ? '收起' : '預覽並複製'}文字卡（{rows.length} 家）
          </button>
          {manual && (
            <>
              <textarea
                aria-label="你的量尺文字卡"
                readOnly
                rows={6}
                value={text}
                onFocus={(e) => e.target.select()}
              />
              <button className="pl-link" onClick={copy}>
                <Copy size={16} />
                複製這 {rows.length} 家的答案
              </button>
            </>
          )}
          <div role="status">{status}</div>
        </>
      ) : (
        <p>
          {answered.length
            ? '只勾選想交給朋友的媒體，再預覽圖卡或文字卡。'
            : '填一家就能做圖卡，不用全部填完。'}
        </p>
      )}

      <button className="pl-link" onClick={close}>
        繼續填寫
      </button>
    </section>
  )
}
