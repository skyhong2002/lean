import { useEffect, useRef, useState } from 'react'
import { cardText, drawCard } from './card'
import { ClipboardList } from 'lucide-react'
import type { SessionMetrics } from './metrics'
import { MEDIA } from './catalog'

export function MetricsPanel({ metrics: m }: { metrics: SessionMetrics }) {
  const complete = m.completedMs !== null
  const duration = complete ? (m.completedMs! / 1000).toFixed(1) + ' 秒' : '尚未完成'
  const stats = [
    ['開始作答', m.startedAt === null ? '尚未開始' : '已開始'],
    ['首次完整作答耗時', duration],
    ['全部略過', complete ? (m.allSkipped ? '是' : '否') : '—'],
    ['接觸不足', complete ? m.unfamiliar + ' / ' + MEDIA.length + ' 家' : '—'],
    ['到達可分享的總覽', m.eligible ? '是' : '否'],
    ['預覽圖卡', m.previews + ' 次'],
    ['未匯出即離開預覽', m.cancelled + ' 次'],
    ['請求下載圖卡', m.downloads + ' 次'],
    ['已複製結果文字', m.copiedTexts + ' 次'],
    ['呼叫系統分享', m.nativeRequests + ' 次'],
    ['取消系統分享', m.nativeCancelled + ' 次'],
    ['系統接手分享', m.nativeReturned + ' 次'],
  ]
  return <section className="st-panel study-metrics">
    <p className="st-kicker"><ClipboardList size={17} />主持者工具</p>
    <h2>本次主作答紀錄</h2>
    <p>僅供自願試用時查看，不包含媒體名稱與個別選項。重新整理網頁或在總覽全部清除即可重設。</p>
    <dl>{stats.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <details>
      <summary>如何彙整多次試用？</summary>
      <p>一次試用在每項比例最多算一次。上方次數可供觀察重複操作，不能直接相除。沒有符合條件的試用時請留空。</p>
      <ul>
        <li>首次點選回答或略過算開始。開始率的分母由主持者另記同意試用且看到首題的人次，含未操作就離開者。</li>
        <li>所有媒體都處理過且進入總覽算完成。計時包含停留時間。完成率以開始人次為分母。</li>
        <li>全略過率以完成者為分母。接觸不足按首次完成時的媒體家數計算。</li>
        <li>第一次勾選後顯示圖卡或文字算預覽。預覽率以進入總覽且有可分享結果的試用人次為分母。</li>
        <li>預覽後取消、請求下載、複製結果各以有預覽的試用人次為分母。系統分享取消率另以曾呼叫系統分享的人次為分母。</li>
        <li>呼叫分享或得到系統回應，皆不能證明貼文已發布。請另外詢問分享意願，無須實際發文。</li>
      </ul>
    </details>
    <ExampleCard />
    <h3>觀察筆記</h3>
    <p>先取得同意，請用簡短描述，不記錄姓名、聯絡方式或真實政治選擇。筆記在離開研究頁時清除。</p>
    {[
      '哪裡需要協助？是否認錯品牌、誤解題意或找不到合適的選項？',
      '請未看過題目的收件者只看示例圖卡，重述是誰的觀察、涵蓋的期間和是否代表支持。',
      '是否願意分享？什麼情況下願意再來？',
    ].map(prompt => <label className="st-note" key={prompt}>{prompt}
      <textarea autoComplete="off" rows={2} maxLength={360} />
    </label>)}
    <details>
      <summary>何時要調整或停止？</summary>
      <p>若無法自主完成、常把報導傾向解讀成個人支持，或收件者忽略日期，先修改題目、選項或圖卡再測。有非預期揭露或未經同意的資料傳出時，停止試用並排查。</p>
      <p>回訪率以另行同意且受邀的人數為分母，以實際回訪人數為分子。不要比對回答、帳號或裝置。沒有回訪資料時不能推估留存。</p>
    </details>
  </section>
}

function ExampleCard() {
  const dialog = useRef<HTMLDialogElement>(null)
  const target = useRef<HTMLCanvasElement>(null)
  const [alternative, setAlternative] = useState('')
  useEffect(() => {
    const data = [
      { name: '虛構試刊 A', labels: ['依議題而異'] },
      { name: '虛構試刊 B', labels: ['看不出明顯傾向'] },
    ]
    const period = '2026/01/01 – 2026/01/28'
    const canvas = target.current!
    canvas.setAttribute('aria-label', cardText(data, period))
    try {
      drawCard(canvas, data, period)
    } catch {
      setAlternative(cardText(data, period))
    }
  }, [])
  return <details>
    <summary>給收件者試讀的虛構圖卡</summary>
    <p>先單獨展示範例，請對方自由重述，再追問題意與日期。不必交出存有真實答案的裝置。</p>
    <button className="btn" onClick={() => dialog.current?.showModal()}>單獨展示圖卡</button>
    <dialog ref={dialog} aria-label="虛構範例圖卡">
      <canvas ref={target} role="img" hidden={!!alternative} />
      {alternative && <p>{alternative}</p>}
      <button className="btn" onClick={() => dialog.current?.close()}>關閉範例</button>
    </dialog>
  </details>
}
