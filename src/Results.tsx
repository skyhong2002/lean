import { useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Image, Pencil, RotateCcw, X } from 'lucide-react'
import { QUESTION, type Media, type summary } from './model'
import { MediaMark } from './art/MediaMark'
import { useMediaList } from './expressions/useMediaList'

type ResultsProps = {
  save?: React.ReactNode
  community?: React.ReactNode
  canReset: boolean
  period: string
  round?: string[]
  report: ReturnType<typeof summary>
  onClear: (id: string) => void
  onClearAll: () => void
  onEdit: (id: string) => void
  onShare: () => void
}

export function Results({ save, community, canReset, period, report, round = [], onClear, onClearAll, onEdit, onShare }: ResultsProps) {
  const { groups, answered, pending, skipped } = report
  const next = pending.find(m=>!round.length || round.includes(m.id))
  const total = answered.length + pending.length + skipped.length
  const multiple = groups.reduce((sum, g) => sum + g.items.length, 0) > answered.length
  const focusPending = useRef<string | null>(null)
  const allSkipped = skipped.length === total
  const [expanded, setExpanded] = useState(false)
  const {visible, controls} = useMediaList([...answered, ...skipped, ...pending])
  const matches = new Set(visible.map(item => item.id))
  const included = (item:Media) => matches.has(item.id)
  const waiting = pending.filter(included)
  const ignored = skipped.filter(included)

  function renderItem(item: Media, unmarked = false) {
    return (
      <li key={item.id} className="result-tag">
        <button type="button" ref={el => {
          if (el && unmarked && item.id === focusPending.current) {
            focusPending.current = null
            el.focus()
          }
        }} onClick={() => onEdit(item.id)} aria-label={(unmarked ? '標註' : '修改') + item.name}>
          <MediaMark media={item} />{item.name}{unmarked ? <ChevronRight size={15} /> : <Pencil size={14} />}
        </button>
        {!unmarked && <button type="button" onClick={() => { focusPending.current = item.id; setExpanded(true); onClear(item.id) }} aria-label={item.name + '移回未分類'} title="移回未分類">
          <X size={16} />
        </button>}
      </li>
    )
  }

  return (
    <main className="flow results">
      <div className="flow-heading">
        <div>
          <p className="flow-date">{period}</p>
          <h1>我眼中的媒體</h1>
          <p>{QUESTION}</p>
        </div>
        <div className="flow-actions">
          {next && <button className="btn" onClick={() => onEdit(next.id)}>
            繼續標註 <ArrowRight size={18} />
          </button>}
          {answered.length > 0 && <button className="btn btn-primary" onClick={onShare}>
            <Image size={18} /> 製作分享圖卡
          </button>}
        </div>
      </div>
      {save}
      {community}
      <section className="flow-panel" aria-label="依觀察標籤分組">
        <div className="result-counts" role="status">
          <strong><Check size={18} /> 已答 {answered.length} / {total} 家</strong>
          <span>略過 {skipped.length} 家</span><span>未分類 {pending.length} 家</span>
        </div>
        {answered.length === 0 && <p className="empty-message">
          {allSkipped ? '這一輪全部略過，已完成。沒有任何立場分類，也不會產生圖卡。' :
            '還沒有分類結果。選擇一家媒體開始標註，也可以略過不想回答的題目。'}
        </p>}
        {controls}
        {groups.map(group => group.items.some(included) && (
          <div key={group.id} className="result-group">
            <h2>{group.label}</h2>
            <ul>{group.items.filter(included).map(m => renderItem(m))}</ul>
          </div>
        ))}
        {ignored.length > 0 && <div className="result-group">
          <h2>略過</h2><ul>{ignored.map(m => renderItem(m))}</ul>
        </div>}
        {waiting.length > 0 && <div className="result-group">
          <h2>未分類</h2>
          <div>
            <ul>{(expanded ? waiting : waiting.slice(0,8)).map(m => renderItem(m, true))}</ul>
            {waiting.length > 8 && <button className="flow-link" aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}>{expanded ? '收合未分類媒體' : `顯示其餘 ${waiting.length - 8} 家`}</button>}
          </div>
        </div>}
      </section>
      <footer className="result-foot">
        <div>
          {multiple && <p>複選的媒體會出現在多個群組，已答家數只算一次。</p>}
          {visible.length < total && <p>搜尋只影響顯示。統計和儲存涵蓋整輪回答，分享時再選擇要公開的媒體。</p>}
          <p>點名稱可修改，按 × 會清除該媒體的整筆回答。重新整理會清除本頁未儲存的作答。</p>
        </div>
        {canReset && <button className="btn" onClick={onClearAll}>
          <RotateCcw size={16} /> 全部清除
        </button>}
      </footer>
    </main>
  )
}
