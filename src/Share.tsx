import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, Download, ImagePlus, Link, Share2 } from 'lucide-react'
import { CARD_SIZE, cardPage, cardText, drawCard } from './card'
import { useMediaList } from './expressions/useMediaList'
import { MediaMark } from './art/MediaMark'
import { answerLabels, type Answers, type Media } from './model'
import type { ShareEvent } from './metrics'
import { roundHash } from './round'
import { entryUrl, nativePayload, selectedRows } from './exportData'

type Props = {
  answers: Answers
  media: readonly Media[]
  period: string
  onExit: () => void
  onEvent: (event: ShareEvent) => void
}

export function Share({ answers, media, period, onExit, onEvent }: Props) {
  const [selection, setSelection] = useState(new Set<string>())
  const [file, setFile] = useState<File | null>(null)
  const [noImage, setNoImage] = useState(false)
  const [notice, setNotice] = useState('')
  const [fallback, setFallback] = useState('')
  const [sharing, setSharing] = useState(false)
  const revision = useRef(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [preview, setPreview] = useState(0)
  const {visible, controls} = useMediaList(media, CARD_SIZE)
  const selected = useMemo(() => selectedRows(media, answers, selection), [media, answers, selection])
  const { items, index, count } = useMemo(() => cardPage(selected, preview), [selected, preview])
  const text = cardText(items, period)
  const url = entryUrl(window.location.href)
  const invite = roundHash(media.filter(m => selection.has(m.id)).slice(index * CARD_SIZE, (index+1) * CARD_SIZE).map(m=>m.id))
  const hasNative = typeof navigator.share === 'function'

  useLayoutEffect(() => {
    let active = true
    setFile(null)
    setNoImage(false)
    setFallback('')
    const target = canvas.current!
    try {
      drawCard(target, items, period)
      if (items.length) {
        target.toBlob(blob => {
          if (!active) return
          const name = count > 1 ? `lean-${index + 1}-of-${count}.png` : 'lean.png'
          if (blob) setFile(new File([blob], name, { type: 'image/png' }))
          else setNoImage(true)
        }, 'image/png')
      }
    } catch {
      setNoImage(true)
    }
    // A delayed clipboard or OS callback must never affect a later preview.
    return () => { active = false; revision.current++ }
  }, [items, period, index, count])

  function select(next: Set<string>, page: number) {
    if (next.size && !selection.size) onEvent('previews')
    if (!next.size && selection.size) onEvent('exitPreview')
    setFallback('')
    setNotice('')
    revision.current++
    setFile(null)
    setNoImage(false)
    setSelection(next)
    setPreview(page)
  }

  function include(outlets: readonly Media[]) {
    const next = new Set([...selection, ...outlets.map(m => m.id)])
    const position = media.filter(m => next.has(m.id)).findIndex(m => !selection.has(m.id))
    select(next, Math.floor(position / CARD_SIZE))
  }

  function download() {
    if (!file) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
    onEvent('downloads')
    setNotice('已請瀏覽器下載圖卡。')
  }

  async function copy(kind: 'link' | 'text' | 'invite') {
    const version = revision.current
    const content = kind === 'invite' ? url + invite : kind === 'link' ? url : text
    setFallback('')
    try {
      await navigator.clipboard.writeText(content)
      if (revision.current !== version) return
      if (kind === 'text') onEvent('copiedTexts')
      setNotice(kind === 'invite' ? '已複製同題連結，只含這張圖的媒體名單。' : kind === 'link' ? '已複製不含答案的活動連結。' : '已複製選取的結果。')
    } catch {
      if (revision.current !== version) return
      setFallback(content)
      setNotice('瀏覽器無法自動複製，請選取下方文字自行複製。')
    }
  }

  async function share() {
    if (!text || sharing) return
    const version = revision.current
    setSharing(true)
    setNotice('')
    setFallback('')
    onEvent('nativeRequests')
    try {
      await navigator.share(nativePayload(file, text, url, navigator.canShare?.bind(navigator)))
      if (revision.current !== version) return
      onEvent('nativeReturned')
      setNotice('已交給系統分享，請在所選應用程式確認。')
    } catch (error) {
      if (revision.current !== version) return
      if (error instanceof Error && error.name === 'AbortError') {
        onEvent('nativeCancelled')
        setNotice('已取消分享，原本的選擇已保留。')
      } else {
        setNotice('系統無法分享，請下載圖卡或複製文字。')
      }
    } finally {
      setSharing(false)
    }
  }

  return (
    <main className="flow">
      <button className="flow-back" onClick={onExit}><ArrowLeft size={18} /> 返回總覽</button>
      <div className="flow-heading">
        <div>
          <h1>製作分享圖卡</h1>
          <p>只放入你勾選的媒體。分享或下載到其他地方後，Lean 無法收回副本。</p>
        </div>
      </div>
      <div className="share-grid">
        <section className="flow-panel pick-list" aria-label="選擇要分享的媒體">
          <div className="pick-head"><h2>已選 {selected.length} / {media.length} 家</h2>
            {visible.length > 0 && visible.length < media.length && visible.some(m => !selection.has(m.id)) &&
              <button className="flow-link" onClick={() => include(visible)}>選取本頁</button>}
            <button className="flow-link" disabled={selected.length === media.length} onClick={() => include(media)}>全部選取</button>
            <button className="flow-link" disabled={!selected.length} onClick={() => select(new Set(), 0)}>全部取消</button>
          </div>
          {media.length > CARD_SIZE && <p className="pick-hint">每張最多 {CARD_SIZE} 家，超過會自動分張。搜尋或換頁會保留勾選。</p>}
          {controls}
          {visible.map(m => (
            <label key={m.id}>
              <input type="checkbox" checked={selection.has(m.id)} onChange={e => {
                if (e.target.checked) return include([m])
                const next = new Set(selection)
                next.delete(m.id)
                select(next,index)
              }} />
              <MediaMark media={m} /><span>{m.name}</span>
              <small>{answerLabels(answers[m.id]).join('、')}</small>
            </label>
          ))}
        </section>
        <section className="share-preview" aria-label="分享預覽">
          {count > 1 && <>
            <div className="media-pages">
              <button className="btn" disabled={!index} onClick={() => select(selection,index - 1)}>上一張</button>
              <strong aria-live="polite">第 {index + 1} / {count} 張</strong>
              <button className="btn" disabled={index + 1 === count} onClick={() => select(selection,index + 1)}>下一張</button>
            </div>
            <p className="pick-hint">這張有 {items.length} 家。下載、複製文字或系統分享只包含這一張，請逐張確認。</p>
          </>}
          {!text && <div className="preview-empty">
            <ImagePlus size={44} strokeWidth={1.6} /><h2>勾選媒體後預覽</h2>
            <p>未勾選的內容不會出現在圖卡或文字中。</p>
          </div>}
          <canvas ref={canvas} role="img" aria-label={text || '尚未選擇媒體'} hidden={!text || noImage} />
          {text && noImage && <p>裝置無法產圖，可減少勾選家數或改用下方純文字。</p>}
          {text && <details open={noImage}><summary>查看純文字版本</summary><pre>{text}</pre></details>}
          <div className="flow-actions">
            {hasNative && <button className="btn btn-primary" disabled={!text || sharing || (!file && !noImage)} onClick={share}>
              <Share2 size={18} /> 系統分享
            </button>}
            <button className={hasNative ? 'btn' : 'btn btn-primary'} disabled={!file} onClick={download}>
              <Download size={18} /> 下載圖卡
            </button>
            <button className="btn" disabled={!text} onClick={() => copy('text')}><Copy size={17} /> 複製文字</button>
            {url && <button className="btn" onClick={() => copy('link')}><Link size={17} /> 複製活動連結</button>}
          </div>
          {url && <div className="invite-round">
            <div><strong>邀朋友看同一組媒體</strong><p>只傳這張圖的名單，不含你的回答。朋友依自己作答時的近 28 天來選。</p></div>
            <button className="btn" disabled={!invite} onClick={()=>copy('invite')}><Link size={17}/>複製同題連結</button>
          </div>}
          {url ? <p>活動連結會開啟首頁，不包含你的回答。{hasNative && '系統分享會附上連結，無法附圖時改用文字。'}</p>
            : <p>離線版只分享圖卡或文字，不會附上裝置內的檔案路徑。</p>}
          {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
            <p>目前是本機版。其他裝置需能連到相同網站，才能開啟活動連結。</p>}
          <p className="flow-notice" role="status">{notice}</p>
          {fallback && <textarea readOnly aria-label="手動複製內容" value={fallback}
            onFocus={e => e.target.select()} rows={5} />}
        </section>
      </div>
    </main>
  )
}
