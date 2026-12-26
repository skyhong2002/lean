import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ClipboardList, RotateCcw, Timer } from 'lucide-react'
import { OPTIONS } from './model'
import type { SessionMetrics } from './metrics'
import { MetricsPanel } from './MetricsPanel'
import {
  emptySheet, levels, modeNames, rotation, roundProgress, setMark, tags, terms,
  type Mode, type Round, type Sheet,
} from './studyTasks'
import './study.css'

type StudyProps = { onExit: () => void; metrics: SessionMetrics }
const sections = ['分類與分層', '詞義試讀', '試用紀錄']

export function Study({ onExit, metrics }: StudyProps) {
  const [section, setSection] = useState(0)
  const [group, setGroup] = useState(0)
  const [session, setSession] = useState(0)
  const [confirm, setConfirm] = useState(false)

  function reset() {
    setSession(session + 1)
    setGroup((group + 1) % 4)
    setSection(0)
    setConfirm(false)
  }

  return <main className="study">
    <header className="st-heading">
      <div>
        <h1>試用研究</h1>
        <p>用虛構材料試操作。紀錄只留在本頁，離開即清除，不會送出。</p>
      </div>
      <button className="btn" onClick={onExit}><ArrowLeft size={17} />返回作答</button>
    </header>
    <nav className="st-nav" aria-label="研究項目">
      {sections.map((label, index) => <button key={label} aria-pressed={section === index}
        onClick={() => setSection(index)}>{label}</button>)}
    </nav>
    <div key={session}>
      <section hidden={section !== 0} className="st-panel" aria-label={sections[0]}>
        <Comparison group={group} onGroup={setGroup} />
      </section>
      <section hidden={section !== 1} className="st-panel" aria-label={sections[1]}>
        <WordTest />
      </section>
      <section hidden={section !== 2} aria-label={sections[2]}>
        <MetricsPanel metrics={metrics} />
      </section>
    </div>
    <footer className="st-footer">
      {confirm ? <>
        <p>清除本頁的試刊作答、詞義試讀與筆記，輪換下一組。主作答及其試用紀錄不變。</p>
        <button className="btn" onClick={() => setConfirm(false)}>取消</button>
        <button className="btn btn-primary" onClick={reset}>確認清除</button>
      </> : <>
        <p>更換試讀者前請清除研究資料。共用裝置交接時，也請另外清空主作答。</p>
        <button className="btn" onClick={() => setConfirm(true)}><RotateCcw size={16} />清除研究並換組</button>
      </>}
    </footer>
  </main>
}

// Keep focus near the start of each new task, even when the triggering
// button was the last control in a long list.
function useStepHeading(step: string) {
  const ref = useRef<HTMLHeadingElement>(null)
  const previous = useRef(step)
  useEffect(() => {
    if (previous.current === step) return
    previous.current = step
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [step])
  return { ref, tabIndex: -1 }
}

type ChoiceProps = {
  label: string; options: string[]; selected: string[]; onPick: (value: string) => void
}

function Choices({ label, options, selected, onPick }: ChoiceProps) {
  return <div role="group" aria-label={label} className="st-choices">
    {options.map(option => <button key={option} aria-pressed={selected.includes(option)}
      onClick={() => onPick(option)}>{selected.includes(option) && <Check size={14} aria-hidden="true" />}{option}</button>)}
  </div>
}

function Notes({ label, value, onChange }: {
  label: string; value: string; onChange: (v: string) => void
}) {
  return <label className="st-note">{label}
    <textarea rows={2} maxLength={400} autoComplete="off" value={value}
      placeholder="選填，請勿記錄姓名、帳號或其他識別資訊。" onChange={e => onChange(e.target.value)} />
  </label>
}

const classification = '這份試刊較常呈現哪一方的觀點？'
const recommendation = '你會推薦朋友看這份試刊嗎？'
function prompt(mode: Mode) {
  switch (mode) {
    case 'single': return classification + '（單選）'
    case 'multi': return classification + '（複選）'
    case 'both': return '先複選觀點，再按推薦程度分層。'
    default: return recommendation
  }
}

function Task({ round, sheet, onSheet }: { round: Round; sheet: Sheet; onSheet: (s: Sheet) => void }) {
  const [index, setIndex] = useState(0)
  const { list, mode } = round
  const tier = mode === 'tier' || mode === 'both'
  return <>
    {mode === 'both' && <h3>{classification}</h3>}
    <div className="st-examples">
      {list.map((brief, i) => <div className="st-example" key={brief.name}>
        <div>
          <strong>{brief.name}</strong>
          <p>{brief.text}</p>
        </div>
        {tier && <button className="st-target" aria-pressed={i === index} onClick={() => setIndex(i)}
          aria-label={brief.name + '，' + (sheet.marks[i].level || '待分層') + '，選取進行分層'}>
          {i === index && <Check size={15} />}{sheet.marks[i].level || '待分層'}
        </button>}
        {mode !== 'tier' && <Choices label={brief.name + (mode === 'item' ? '推薦' : '觀點')}
          options={mode === 'item' ? levels : tags}
          selected={mode === 'item' ? [sheet.marks[i].level] : sheet.marks[i].tags}
          onPick={v => onSheet(setMark(sheet, i, mode === 'item' ? 'level' : 'tags', v, mode))} />}
      </div>)}
    </div>
    {tier && <div className="st-tier">
      {mode === 'both' && <h3>{recommendation}</h3>}
      <p aria-live="polite">目前選取 <strong>{list[index].name}</strong>。點選下方一層後將自動換下一份。也可以按試刊的分層按鈕改選。</p>
      <p className="st-active-brief">{list[index].text}</p>
      {levels.map(level => {
        const names = list.filter((_, i) => sheet.marks[i].level === level).map(b => b.name)
        return <button className="st-lane" key={level} aria-pressed={sheet.marks[index].level === level}
          onClick={() => {
            onSheet(setMark(sheet, index, 'level', level, mode))
            const next = sheet.marks.findIndex((mark, i) => i !== index && !mark.level)
            if (next >= 0) setIndex(next)
          }}>
          <strong>{level}</strong>
          <span>{names.length ? names.join('、') : '—'}</span>
        </button>
      })}
    </div>}
  </>
}

type Trial = {
  mode: Mode; elapsed: number; skips: number; revisions: number
  willing: string; notes: string
}

function Comparison({ group, onGroup }: { group: number; onGroup: (g: number) => void }) {
  const rounds = rotation(group)
  const [trials, setTrials] = useState<Trial[]>([])
  const [start, setStart] = useState<number | null>(null)
  const [review, setReview] = useState<Trial | null>(null)
  const [sheet, setSheet] = useState(() => emptySheet(4))
  const [feedback, setFeedback] = useState('')
  const [decision, setDecision] = useState('')
  const heading = useStepHeading(`${trials.length}/${review ? 'review' : start === null ? 'ready' : 'task'}`)
  const round = rounds[trials.length]
  const begin = () => {
    setSheet(emptySheet(round.list.length))
    setStart(performance.now())
  }

  if (review) return <>
    <p className="st-kicker">第 {trials.length + 1} 回合完成</p>
    <h2 {...heading}>你會想分享這回合的結果嗎？</h2>
    <p>只記錄意願，不會開啟分享或發布內容。</p>
    <Choices label="分享意願" options={['願意', '不願意', '還不確定', '略過']} selected={[review.willing]}
      onPick={willing => setReview({ ...review, willing })} />
    <Notes label="哪個地方最容易誤解或誤觸？試著說說這題問的是什麼。" value={review.notes}
      onChange={notes => setReview({ ...review, notes })} />
    <button className="btn btn-primary" onClick={() => {
      setTrials([...trials, review])
      setReview(null)
    }}>{trials.length + 1 === rounds.length ? '查看比較' : '下一回合'} <ArrowRight size={16} /></button>
  </>

  if (!round) return <>
    <p className="st-kicker">組別 {'ABCD'[group]} · 五回合完成</p>
    <h2 {...heading}>哪種操作最適合表達你的意思？</h2>
    <p>每回合四份試刊。並用會做兩種判斷，且固定排在最後，耗時可能受熟悉度或疲勞影響。</p>
    <div className="st-results">
      {trials.map(trial => <div key={trial.mode}>
        <strong>{modeNames[trial.mode]}</strong>
        <span>{trial.elapsed.toFixed(1)} 秒</span>
        <span>略過 {trial.skips} 份 · 變更 {trial.revisions} 次</span>
        <span>分享意願　{trial.willing || '未填'}</span>
        {trial.notes && <p>{trial.notes}</p>}
      </div>)}
    </div>
    <small>同一試刊再次更動已填的欄位計一次變更，包括增減複選。任一題略過就算該份略過。</small>
    <Notes label="比較只分類、只分層和兩者並用的負擔。偏好哪一種？理由是什麼？" value={feedback} onChange={setFeedback} />
    <details>
      <summary>主持者判讀與回饋</summary>
      <p>另請未作答者只看去識別示例圖卡，重述誰做了判斷、期間和題意。若把觀察讀成支持，先改寫再試。</p>
      <p>看同一題下的誤解、操作時間和略過率。若分層沒有帶來理解或表達上的好處，可只保留分類。小樣本不代表大眾偏好。</p>
      <Notes label="收件者重述、採用或暫緩理由與待驗證問題" value={decision} onChange={setDecision} />
    </details>
  </>

  const progress = roundProgress(sheet, round.mode)
  return <>
    {trials.length === 0 && start === null ? <>
      <p className="st-kicker"><ClipboardList size={17} /> 操作對照 · 五回合</p>
      <h2 {...heading}>同一個問題，換個方式回答</h2>
      <p>先試單選與複選，再比較逐項推薦與分層（Tier list），最後兩種並用。每次看四份虛構試刊，任何一題都能略過。</p>
      <h3>選擇試用組別</h3>
      <p>依序輪換 A、B、C、D 組，讓名單與先後順序交錯。</p>
      <Choices label="試用組別" options={['A', 'B', 'C', 'D']} selected={['ABCD'[group]]}
        onPick={g => onGroup('ABCD'.indexOf(g))} />
      <ol className="st-steps">
        {rounds.map(task => <li key={task.mode}>{modeNames[task.mode]}</li>)}
      </ol>
    </> : <>
      <p className="st-kicker">{'ABCD'[group]} 組 · {trials.length + 1} / {rounds.length}　{modeNames[round.mode]}</p>
      <h2 {...heading}>{prompt(round.mode)}</h2>
    </>}
    {start === null ? <>
      <p>開始後計時，含停留時間，至按下「完成本回合」為止。</p>
      <button className="btn btn-primary" onClick={begin}><Timer size={17} />開始第 {trials.length + 1} 回合</button>
    </> : <>
      <Task round={round} sheet={sheet} onSheet={setSheet} />
      <div className="st-action">
        <span aria-live="polite">已處理 {progress.complete} / {progress.total} 份</span>
        <button disabled={progress.complete !== progress.total} className="btn btn-primary" onClick={() => {
          setReview({
            mode: round.mode, skips: progress.skips, revisions: sheet.revisions,
            elapsed: (performance.now() - start) / 1000, notes: '', willing: '',
          })
          setStart(null)
        }}>完成本回合 <ArrowRight size={17} /></button>
      </div>
    </>}
  </>
}

const directionTerms = OPTIONS.filter(o => ['blue', 'green', 'white', 'red'].includes(o.id))

function LabelReading() {
  const [revealed, reveal] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [responses, setResponses] = useState<Record<string, string>>({})
  return <div className="st-reading">
    <h3>這些簡稱讓你想到什麼？</h3>
    <p>請先用自己的話解釋四個詞。想不到可以留白，不需要說明自己的政治立場。</p>
    {directionTerms.map(term => <div key={term.id}>
      {revealed ? <>
        <p><strong>{term.label}</strong>　你的理解　{notes[term.id] || '未填'}</p>
        <p>試用題文　{term.description}</p>
        <Choices label={term.label + '的指涉是否一致'} options={['相近', '不同', '仍不清楚', '略過']}
          selected={[responses[term.id]]} onPick={v => setResponses({...responses, [term.id]: v})} />
      </> : <Notes label={'你怎麼理解「' + term.label + '」？'} value={notes[term.id] ?? ''}
        onChange={v => setNotes({...notes, [term.id]: v})} />}
    </div>)}
    {revealed ? <small>這些指涉是待測的題文，沒有標準答案。留意各詞是否在描述同一種關係。</small> :
      <button className="btn" onClick={() => reveal(true)}>與試用題文對照</button>}
  </div>
}

const shortLabels = ['中立', '偏藍', '偏綠', '偏白', '偏紅', '其他', '難判斷', '略過']
const detailedLabels = ['多方並陳', '看不出明顯傾向', '和我的觀點相近', '特定觀點較突出', '依議題而異', '接觸不足', '有接觸但難判斷', '略過']
type Reading = { choice: string; reason: string }

function WordTest() {
  const [habit, setHabit] = useState('')
  const [readings, setReadings] = useState<Reading[]>([])
  const [choice, setChoice] = useState('')
  const [reason, setReason] = useState('')
  const [decision, setDecision] = useState('')
  const heading = useStepHeading(habit + readings.length)
  const detailed = readings.length >= terms.length
  const index = readings.length % terms.length
  const done = readings.length === 2 * terms.length
  if (done) return <>
    <p className="st-kicker">詞義試讀 · {habit}</p>
    <h2 {...heading}>兩次的理解有什麼不同？</h2>
    <p>沒有標準答案。逐一對照兩次的理由，找出哪些詞讓你對同一件事有不同理解。</p>
    {terms.map((term, i) => <article className="st-reading" key={term.scene}>
      <h3>情境 {i + 1}</h3>
      <p>{term.scene}</p>
      {[i, i + terms.length].map((n, pass) =>
        <p key={n}><strong>{pass === 0 ? '簡稱' : '具體描述'}　{readings[n].choice}</strong>　{readings[n].reason}</p>)}
      <small>換個角度想　{term.contrast}</small>
    </article>)}
    <LabelReading />
    <details>
      <summary>主持者判讀與決策</summary>
      <p>在不同接觸習慣下，若受測者能自行重述相近的含義，可保留該詞。若同一詞同時被用於「沒看過」和「多方並陳」，先拆分再測。</p>
      <p>若政治顏色的指涉缺少共識，或具體描述仍被理解成支持某政黨，先取消該選項。不以多數或專家意見校正個人的政治觀點。</p>
      <Notes label="哪些描述有改善？整理容易混淆的詞、反例及保留、拆分或取消的依據。" value={decision} onChange={setDecision} />
    </details>
  </>
  if (!habit) return <>
    <p className="st-kicker">詞義試讀 · 兩輪各五題</p>
    <h2 {...heading}>你怎麼理解「中立」？</h2>
    <p>兩輪會看到相同的虛構情境，第一輪選簡稱，第二輪改用具體描述。只需說明你怎麼讀，不會計分。</p>
    <h3>你平常多常接觸新聞？</h3>
    <Choices label="接觸新聞的頻率" options={['常看', '偶爾看', '很少看', '不回答']} selected={[]} onPick={setHabit} />
  </>
  return <>
    <p className="st-kicker">{detailed ? '第二輪 · 具體描述' : '第一輪 · 簡稱'}　{index + 1} / {terms.length}</p>
    <h2 {...heading}>{terms[index].scene}</h2>
    <p>哪個詞最接近你看到的情況？</p>
    <Choices label="選出最接近的詞" options={detailed ? detailedLabels : shortLabels}
      selected={[choice]} onPick={setChoice} />
    <Notes label={detailed ? '這次的描述有幫助嗎？為什麼？' : '你選的詞是什麼意思？哪些線索讓你這麼想？'}
      value={reason} onChange={setReason} />
    <button className="btn btn-primary" disabled={!choice} onClick={() => {
      setReadings([...readings, { choice, reason }])
      setChoice('')
      setReason('')
    }}>
      {index + 1 < terms.length ? '下一個情境' : detailed ? '對照兩輪結果' : '進入第二輪'}
      <ArrowRight size={17} />
    </button>
  </>
}
