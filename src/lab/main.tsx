import '../base.css'
import { LiveHeader } from './LiveHeader'
import { LiveFooter, LiveGuide } from './LiveFooter'
import { EventStrip, Headlines, NewsProvider } from '../news/Headlines'
import { Masthead, OutletRanking } from './ReaderDashboard'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowRight, Check, Copy, Download, Search } from 'lucide-react'
import { Wordmark } from '../art/Art'
import { MediaMark } from '../art/MediaMark'
import { ALL_MEDIA } from '../catalog'
import { Directory, useDirectory } from '../live'
import { Traffic } from '../insights/Traffic'
import { SourceLinks } from '../insights/SourceLinks'
import '../insights/insights.css'
import { Submit, useReaders } from './Stream'
import {
  type Answers,
  type Media,
  OPTIONS,
  QUESTION,
  answerLabels,
  observationPeriod,
  setAnswer,
  toggleChoice,
} from '../model'
import { readRound, roundHash } from '../round'
import { cardText, drawCard } from '../card'
import { classify, recoverCard, type Outlet } from './model'
import { previousPath } from './links'
import './style.css'
import './dashboard.css'

const live = import.meta.env.MODE === 'live'

const tabs = ['朋友對照', '讀者觀察', '媒體地圖']
const paths = ['#friends', '#readers', '#map', '#sources']
if (live) tabs.push('來源對照', '說明', '即時新聞')
const fmt = (v: number | null) =>
  v === null ? '未提供' : v === 0 ? '這段時間未收錄' : v.toLocaleString('zh-TW') + ' 篇'
const labels = (a: Answers[string]) => (a?.includes('skip') ? '略過' : answerLabels(a).join('、') || '—')
const defaultIds = ['pts', 'tvbs', 'setn', 'udn', 'ltn']
const title = (v: string) => {
  document.title = v + '｜Lean'
}

function CopyButton({ content, label }: { content: string; label: string }) {
  const [state, status] = useState('')
  useEffect(() => status(''), [content])
  return (
    <>
      <button
        disabled={!content}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(content)
            status('已複製')
          } catch {
            status('請手動複製')
          }
        }}
      >
        <Copy />
        {label}
      </button>
      <span role="status">{state}</span>
      {state === '請手動複製' && (
        <textarea readOnly aria-label={label} value={content} onFocus={(e) => e.target.select()} />
      )}
    </>
  )
}

function Question({ m, answers, save }: { m: Media; answers: Answers; save: (a: Answers) => void }) {
  return (
    <section className="question">
      <div className="identity">
        <MediaMark media={m} />
        <h2 tabIndex={-1}>{m.name}</h2>
      </div>
      <p>近 28 天，{QUESTION}</p>
      {live && <details className="evidence">
        <summary>這次看哪些報導和影片？</summary>
        <p>{m.scope}</p>
        <SourceLinks id={m.id} period={observationPeriod()} />
      </details>}
      <div className="choices">
        {OPTIONS.map(({ id, label, description }, i) => (
          <button
            key={id}
            aria-pressed={!!answers[m.id]?.includes(id)}
            title={description}
            onClick={() => save(setAnswer(answers, m.id, toggleChoice(answers[m.id], id)))}
          >
            {answers[m.id]?.includes(id) && <Check />}
            {label}
            {i < 4 && <small>{description.slice(4).replace(/的觀點$/, '')}</small>}
          </button>
        ))}
      </div>
      <small>前四項可複選，其餘單選。再點一次可取消。</small>
    </section>
  )
}

function HistoryComparison({
  media,
  period,
  link,
  close,
  reply,
}: {
  reply: string
  media: Media[]
  period: string
  link: string
  close: () => void
}) {
  const [mine, editMine] = useState('')
  const [theirs, editTheirs] = useState(reply)
  const a = recoverCard(mine, media, link, period)
  const b = recoverCard(theirs, media, link, period)
  return (
    <section className="sheet">
      <h1>找回對照</h1>
      <p>在聊天紀錄各複製一則完整訊息，隔天也能比。只顯示分享過的選項，不會改動今天的答案或統計。</p>
      <label>
        我傳出的訊息
        <textarea
          autoComplete="off"
          maxLength={2000}
          value={mine}
          onChange={(e) => editMine(e.target.value)}
        />
      </label>
      {mine && a.error && <p role="alert">{a.error}</p>}
      <label>
        朋友回覆的訊息
        <textarea
          autoComplete="off"
          maxLength={2000}
          value={theirs}
          onChange={(e) => editTheirs(e.target.value)}
        />
      </label>
      {theirs && b.error && <p role="alert">{b.error}</p>}
      {a.answers && b.answers && (
        <div aria-live="polite">
          <h2>兩人分享的答案</h2>
          <p>
            我　{a.period}
            <br />
            朋友　{b.period}
          </p>
          {a.period !== b.period && <p className="callout">觀察期間不同，請留意日期差異。</p>}
          <div className="columns">
            <b>媒體</b>
            <b>我</b>
            <b>朋友</b>
          </div>
          {media.map((m) => (
            <div className="columns" key={m.id}>
              <span>{m.name}</span>
              <span>{labels(a.answers[m.id])}</span>
              <span>
                {labels(b.answers[m.id])}
                <small>{classify(a.answers[m.id], b.answers[m.id])}</small>
              </span>
            </div>
          ))}
        </div>
      )}
      <button onClick={close}>清除貼文並回到本輪</button>
    </section>
  )
}

function Share({
  media,
  answers,
  period,
  compare,
  invited,
  keep,
  retain,
  fault,
  paste,
  edit,
}: {
  paste: string
  edit: (v: string) => void
  invited: boolean
  keep: boolean
  retain: (v: boolean) => void
  fault: boolean
  media: Outlet[]
  answers: Answers
  period: string
  compare: (a: { answers: Answers; period: string }) => void
}) {
  const [shared, select] = useState<string[]>([])
  const [error, warn] = useState('')
  const [downloadFailed, setDownloadFailed] = useState(false)
  const rows = media
    .filter((m) => shared.includes(m.id))
    .map((m) => ({ name: m.name, labels: answerLabels(answers[m.id]) }))
  const link = location.origin + location.pathname + roundHash(media.map((m) => m.id))
  const content = rows.length
    ? [
        invited
          ? '我選好了！回原本的 Lean 分頁貼上這則訊息。若分頁已關閉，開連結選「找回對照」。'
          : '我選好了！回 Lean 貼上這則訊息比較。若分頁已關閉，開連結選「找回對照」。',
        link,
        '',
        cardText(rows, period),
      ].join('\n')
    : ''
  function download() {
    try {
      const canvas = document.createElement('canvas')
      drawCard(canvas, rows, period)
      const a = document.createElement('a')
      a.href = canvas.toDataURL()
      a.download = 'Lean.png'
      a.click()
      setDownloadFailed(false)
    } catch {
      setDownloadFailed(true)
    }
  }
  return (
    <section id="exchange" className="sheet">
      <h2>你想讓朋友看到哪些答案？</h2>
      <p>等兩人都選完再交換。對方會直接看到你勾選的答案，請先確認下面的訊息。</p>
      {media
        .filter((m) => answerLabels(answers[m.id]).length)
        .map((m) => (
          <label className="check" key={m.id}>
            <input
              type="checkbox"
              checked={shared.includes(m.id)}
              onChange={(e) =>
                select(e.target.checked ? [...shared, m.id] : shared.filter((id) => id !== m.id))
              }
            />
            {m.name}　{labels(answers[m.id])}
          </label>
        ))}
      {content && <pre>{content}</pre>}
      {content && !keep && (
        <label className="check">
          <input type="checkbox" checked={keep} onChange={(e) => retain(e.target.checked)} />
          等回覆時在此分頁暫存我的選項和名單，至台灣時間午夜
        </label>
      )}
      {content && (
        <p role="status">
          {fault ? '暫存失敗。' : keep ? '本分頁可重整至午夜。' : '重整會清除答案。'}
          關閉分頁或跨日後，可用聊天紀錄「找回對照」。
        </p>
      )}
      <div className="actions">
        <CopyButton label={invited ? '複製回覆和勾選的答案' : '複製勾選的答案'} content={content} />
        <button disabled={!content} onClick={download}>
          <Download />
          下載圖卡
        </button>
      </div>
      {downloadFailed && <p role="alert">無法下載圖卡，請改用文字。</p>}
      <h2>收到對方的答案了嗎？</h2>
      <textarea
        aria-label="朋友的文字卡"
        maxLength={2000}
        placeholder="貼上對方從 Lean 複製的完整文字卡"
        value={paste}
        onChange={(e) => {
          edit(e.target.value)
          warn('')
        }}
      />
      <button
        className="primary"
        disabled={!paste}
        onClick={() => {
          const other = recoverCard(paste, media, link, period)
          if (!other.answers) return warn(other.error)
          compare(other)
          edit('')
          warn('')
          window.scrollTo(0, 0)
        }}
      >
        對照兩人的答案
      </button>
      <p role="alert">{paste && error}</p>
    </section>
  )
}

type Draft = { answers: Answers; save: Dispatch<SetStateAction<Answers>> }
type HistoryDraft = { media: Media[]; link: string; reply: string }
function Friends({
  all,
  period,
  answers,
  save,
  roster,
  updateRoster,
  keep,
  retain,
  fault,
  recover,
}: Draft & {
  recover: (history: HistoryDraft) => void
  all: Outlet[]
  period: string
  roster: string[]
  updateRoster: (ids: string[]) => void
  keep: boolean
  retain: (v: boolean) => void
  fault: boolean
}) {
  const invite = readRound(location.hash)
  const [bad, clearError] = useState(
    location.hash.startsWith('#/contribute/') && (invite.length < 2 || invite.length > 5),
  )
  const defaults = live ? all.slice(0,5).map(m=>m.id) : defaultIds
  const [ids, setIds] = useState(invite.length >= 2 && invite.length <= 5 ? invite : roster.length ? roster : defaults)
  useEffect(() => {
    if (ids.length >= 2 && ids.length <= 5) updateRoster(ids)
  }, [ids, updateRoster])
  const [paste, edit] = useState('')
  const [card, receive] = useState<{ answers: Answers; period: string }>()
  const other = card?.answers
  const [step, go] = useState(-1)
  const [picking, pick] = useState(false)
  useEffect(() => {
    if (step >= 0) document.querySelector<HTMLElement>('.solo .question h2')?.focus({ preventScroll: true })
  }, [step])
  // Links use canonical IDs. Both people see the current ranking, regardless of pick order.
  const media = live ? all.filter(m => ids.includes(m.id)) : ids.flatMap(id => all.filter(m => m.id === id))
  const invited = invite.length >= 2 && invite.length <= 5
  const finished = media.length > 0 && media.every((m) => answers[m.id]?.length)
  const link = location.origin + location.pathname + roundHash(ids)
  function reset() {
    save(Object.fromEntries(Object.entries(answers).filter(([id]) => !ids.includes(id))))
    receive(undefined)
    edit('')
    retain(false)
    go(-1)
  }
  if (bad)
    return (
      <p>
        名單連結不完整，請對方再傳一次。
        <button
          onClick={() => {
            clearError(false)
            location.hash = '#friends'
          }}
        >
          改用預設名單
        </button>
      </p>
    )
  if (picking && media.length === ids.length)
    return (
      <section className="sheet">
        <h1>選 2 到 5 家</h1>
        {ids.length === 5 && <p>已選滿 5 家。先取消一家，就可以換上另一家。</p>}
        <div className="actions sticky">
          <button
            className="primary"
            disabled={media.length < 2}
            onClick={() => {
              pick(false)
              if (location.hash.startsWith('#/contribute/')) location.hash = '#friends'
            }}
          >
            確認名單（{media.length}）
          </button>
          <button onClick={() => setIds(defaults)}>恢復預設</button>
        </div>
        <div className="rows">
          {all.map((m) => (
            <button
              key={m.id}
              aria-pressed={ids.includes(m.id)}
              disabled={!ids.includes(m.id) && ids.length >= 5}
              onClick={() => setIds(ids.includes(m.id) ? ids.filter((id) => id !== m.id) : [...ids, m.id])}
            >
              <MediaMark media={m} />
              {m.name}
              {ids.includes(m.id) && <Check />}
            </button>
          ))}
        </div>
      </section>
    )
  if (media.length !== ids.length || !media.length)
    return (
      <p>
        部分媒體目前不在名單中。
        {live && <button onClick={() => recover({
          media: ALL_MEDIA.filter(m => ids.includes(m.id)), link, reply: paste,
        })}>找回對照</button>}
        <button
          onClick={() => {
            reset()
            setIds([])
            pick(true)
          }}
        >
          重選名單
        </button>
      </p>
    )
  if (step >= 0)
    return (
      <div className="solo">
        <div className="progress">
          {media.map((m, i) => (
            <button
              key={m.id}
              aria-label={m.name}
              aria-current={step === i ? 'step' : undefined}
              onClick={() => go(i)}
            >
              <MediaMark media={m} />
              {answers[m.id]?.length ? <Check /> : i + 1}
            </button>
          ))}
        </div>
        <Question m={media[step]} answers={answers} save={save} />
        <div className="actions">
          <button onClick={() => go(-1)}>回對照表</button>
          <button
            className="primary"
            disabled={!answers[media[step].id]?.length}
            onClick={() => {
              window.scrollTo(0, 0)
              const next = media.findIndex((m, i) => i > step && !answers[m.id]?.length)
              go(next >= 0 ? next : media.findIndex((m) => !answers[m.id]?.length))
            }}
          >
            {finished ? '看結果' : '下一家'}
            <ArrowRight />
          </button>
        </div>
      </div>
    )
  const different = (m: Media) => ['部分重疊', '選項不同'].includes(classify(answers[m.id], other?.[m.id]))
  const same = media.filter((m) => classify(answers[m.id], other?.[m.id]) === '選項相同').length
  const diff = media.filter((m) =>
    ['部分重疊', '選項不同'].includes(classify(answers[m.id], other?.[m.id])),
  ).length
  return (
    <>
      <div className="split">
        <div className="intro">
          {invited && !other && (
            <p className="callout">朋友邀你比較這 {ids.length} 家。先自己選，答完再貼上朋友的訊息。</p>
          )}
          <h1>
            {other ? (
              <>
                選項相同 {same} 家，
                <br />
                有差異 {diff} 家。
              </>
            ) : (
              <>
                同一家媒體，
                <br />
                你我看到的<span>一樣嗎？</span>
              </>
            )}
          </h1>
          {card && card.period !== period && (
            <p className="callout">
              觀察期間不同
              <br />
              我　{period}
              <br />
              朋友　{card.period}
            </p>
          )}
          <p>
            {other
              ? '點選媒體可改自己的答案。略過、難判斷、接觸不足或未分享的項目都不比較。'
              : '挑同樣的 ' +
                media.length +
                ' 家媒體，各自選出常看到的觀點。交換文字卡，找出最想聊的那一家。'}
          </p>
          <div className="actions">
            {finished && (
              <button
                className="primary"
                onClick={() => document.getElementById('exchange')?.scrollIntoView()}
              >
                {other ? '回覆朋友' : invited ? '貼上或分享答案' : '交換答案'}
                <ArrowRight />
              </button>
            )}
            <button
              className={finished ? '' : 'primary'}
              onClick={() =>
                go(
                  Math.max(
                    0,
                    media.findIndex((m) => !answers[m.id]?.length),
                  ),
                )
              }
            >
              {finished ? '修改答案' : invited ? '換我選' : '開始選'}
              <ArrowRight />
            </button>
            <button
              onClick={() => {
                edit('')
                pick(true)
                receive(undefined)
              }}
            >
              換名單
            </button>
            <button
              onClick={() => {
                recover({ media, link, reply: paste })
                edit('')
                window.scrollTo(0, 0)
              }}
            >
              找回對照
            </button>
            {media.some((m) => answers[m.id]) && <button onClick={reset}>清除這輪</button>}
          </div>
          <label className="check keep">
            <input type="checkbox" checked={keep} onChange={(e) => retain(e.target.checked)} />
            在這個分頁暫存我的選項和名單
          </label>
          <small>
            {fault
              ? '無法操作分頁儲存，請檢查瀏覽器設定。'
              : keep
                ? '重整可接著答，台灣時間跨日失效。朋友的答案不儲存。'
                : '重整會清除本頁答案。'}
          </small>
          <div className="invite">
            {!invited && !other && (
              <CopyButton
                content={
                  '想和你比比看，這 ' +
                  media.length +
                  ' 家媒體，我們看到的一樣嗎？先各自選，選完再交換文字卡。\n' +
                  link
                }
                label="複製邀請（不含答案）"
              />
            )}
            <small>{!live && '限能開啟此預覽的人。'}關掉分頁後，可貼兩則訊息找回對照。</small>
          </div>
        </div>
        <div className="board">
          <div className="columns">
            <b>媒體</b>
            <b>我</b>
            <b>朋友</b>
          </div>
          {[...media]
            .sort((a, b) => Number(different(b)) - Number(different(a)))
            .map((m) => (
              <button
                className={different(m) ? 'columns different' : 'columns'}
                key={m.id}
                onClick={() => {
                  go(media.indexOf(m))
                  window.scrollTo(0, 0)
                }}
              >
                <span>
                  <MediaMark media={m} />
                  {m.name}
                </span>
                <span>{labels(answers[m.id])}</span>
                <span>
                  {labels(other?.[m.id])}
                  {other && <small>{classify(answers[m.id], other[m.id])}</small>}
                </span>
              </button>
            ))}
          <small>
            {other
              ? diff
                ? '有差異的排在前面，挑一家聊聊彼此看過的報導。'
                : '試著聊聊，哪些報導讓你們這樣選？'
              : finished
                ? '在下方勾選想分享的答案。'
                : '點任一家開始。破折號表示尚無可顯示的答案。'}
          </small>
        </div>
      </div>
      {finished && (
        <Share
          key={JSON.stringify(answers)}
          media={media}
          answers={answers}
          period={period}
          paste={paste}
          edit={edit}
          compare={receive}
          invited={invited}
          keep={keep}
          retain={retain}
          fault={fault}
        />
      )}
    </>
  )
}

function Readers({ all, answers, save, focus, active }: Draft & { active: boolean; all: Outlet[]; focus: { id: string; annotate?: boolean } }) {
  const pub = useReaders()
  const [notice, notify] = useState('')
  const [sent, record] = useState<Answers>({})
  const [first, left] = useState(live ? '' : 'pts')
  const [second, right] = useState(live ? '' : 'tvbs')
  const a = all.find(m=>m.id===first)?.id ?? all.find(m=>m.id!==second)?.id ?? ''
  const b = all.find(m=>m.id===second && m.id!==a)?.id ?? all.find(m=>m.id!==a)?.id ?? ''
  const [withdraw, choose] = useState('')
  const [withdrawNotice, confirmWithdrawal] = useState('')
  const [smallScreen] = useState(() => matchMedia('(max-width: 640px)'))
  const [mobile, setMobile] = useState(smallScreen.matches)
  useEffect(() => {
    const resize = () => setMobile(smallScreen.matches)
    smallScreen.addEventListener('change', resize)
    return () => smallScreen.removeEventListener('change', resize)
  }, [smallScreen])
  const [editing, edit] = useState('')
  const pair = [a, b].map((id) => all.find((m) => m.id === id))
  useEffect(() => {
    if (!focus.id) return edit('')
    left(focus.id)
    right(focus.id === b ? a : b)
    edit(focus.annotate ? focus.id : '')
  }, [focus])
  const item = all.find((m) => m.id === editing)
  if (item)
    return (
      <div className="solo">
        <Question m={item} answers={answers} save={save} />
        <Submit
          key={item.id}
          id={item.id}
          choices={answers[item.id]}
          back={(msg, removed) => {
            if (removed)
              save((latest) =>
                latest[item.id] === answers[item.id] ? setAnswer(latest, item.id, []) : latest,
              )
            if (removed !== undefined)
              record((prev) => setAnswer(prev, item.id, removed ? [] : (answers[item.id] ?? [])))
            edit('')
            confirmWithdrawal('')
            notify(item.name + ' · ' + msg)
            window.scrollTo(0, 0)
          }}
        />
      </div>
    )
  // Keep keyboard navigation in the same order as the visible columns.
  const masthead = live && !!all.length && <Masthead all={all} onPick={id => {
    left(id)
    right(id === b ? a : b)
  }} />
  return (
    <>
      <h1 className="sr-only">讀者怎麼看這兩家媒體？</h1>
      <div className="reader-grid">
        {!mobile && masthead}
        <div className="reader-center">
          <div className="reader-heading">
            <h2>讀者觀察</h2>
            <a href="#friends">邀朋友對照 →</a>
          </div>
          <div className="reader-state" role="status">
            {notice && <strong>{notice}　</strong>}
            {pub.state}。斜線代表暫無資料。
            {Object.keys(answers).length > 0 && '「我」是本頁選項，只有送出才列入統計。'}
          </div>
          {!!all.length && <>
            <section className="board compare" id="reader-pair" tabIndex={-1} aria-label="讀者即時觀察">
              <div className="duo">
                {pair.map((m, i) => {
                  const report = pub.reports.find((r) => r.id === m?.id)
                  return (
                    <div className="side" key={i}>
                      <div className="identity">
                        {m && <MediaMark media={m} />}
                        <select
                          aria-label={'媒體 ' + (i + 1)}
                          value={m?.id ?? ''}
                          onChange={(e) => {
                            left(i ? a : e.target.value)
                            right(i ? e.target.value : b)
                          }}
                        >
                          {!m && <option value="">請選擇媒體</option>}
                          {all
                            .filter((t) => t.id !== pair[1 - i]?.id)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                        </select>
                      </div>
                      {m && (
                        <>
                          <p>
                            24h 收錄 {fmt(m.count)}
                            <br />
                            {report ? report.total + ' 份回覆' : '尚無統計'}
                            {answers[m.id] && <b> · {answers[m.id] === sent[m.id] ? '本頁已送出' : '草稿'}</b>}
                          </p>
                          <button
                            className="primary"
                            aria-label={
                              (answers[m.id]
                                ? answers[m.id] === sent[m.id]
                                  ? '修改我的觀察'
                                  : '檢查並送出'
                                : '加上我的觀察') +
                              '，' +
                              m.name
                            }
                            onClick={() => {
                              edit(m.id)
                              window.scrollTo(0, 0)
                            }}
                          >
                            {answers[m.id]
                              ? answers[m.id] === sent[m.id]
                                ? '修改我的觀察'
                                : '檢查並送出'
                              : '加上我的觀察'}
                            <ArrowRight />
                          </button>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
              {OPTIONS.map(({ id, label }) => (
                <div key={id} className="metric" data-choice={id}>
                  <strong>{label}</strong>
                  {pair.map((m, i) => {
                    const report = pub.reports.find((r) => r.id === m?.id && r.total > 0)
                    const mine = m && answers[m.id]?.includes(id)
                    const value = report ? ((report.counts[id] * 100) / report.total).toFixed(1) + '%' : ''
                    return (
                      <div className="bar" key={i}>
                        <span className="sr">{m?.name}</span>
                        <div className={report ? '' : 'missing'}>
                          <div style={{ width: value || 0 }} />
                        </div>
                        <span>
                          {mine && <b>我 </b>}
                          {value || '—'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </section>
            <p className="reader-caption">
              近 28 天每個瀏覽器每家只計最後一份。分母含略過，可複選，合計可能超過 100%。結果不代表全民意見。
            </p>
          </>}
          {live && <details className="evidence">
            <summary>撤回先前的觀察</summary>
            <label>查詢本瀏覽器曾送出的媒體（含榜外）
              <select value={withdraw} onChange={e=>{choose(e.target.value); confirmWithdrawal('')}}>
                <option value="">請選擇媒體</option>
                {ALL_MEDIA.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <div role="status">{withdrawNotice}</div>
            {withdraw && <Submit key={withdraw} id={withdraw} withdrawOnly back={(msg,removed)=>{
              choose('')
              confirmWithdrawal(msg)
              if (removed) {
                notify('')
                record(prev=>setAnswer(prev,withdraw,[]))
              }
            }} />}
          </details>}
          {live && active && <EventStrip onMore={() => {location.hash='#news'}} />}
        </div>
        {!!all.length && <OutletRanking all={all} first={a} second={b}
          onPick={id=>{left(a); right(id)}} />}
        {live && active && <aside className="reader-news" aria-label="最新報導">
          <Headlines compact onMore={() => {location.hash='#news'}} />
        </aside>}
        {mobile && masthead}
      </div>
    </>
  )
}

function MapView({ all, time, open }: { all: Outlet[]; time: string; open: (id: string) => void }) {
  const [expanded, expand] = useState(false)
  const [focus, select] = useState('')
  const [attempt, set] = useState<{ pair: Outlet[]; time: string; guess?: string }>()
  const ranked = all.filter((m) => m.count !== null).sort((a, b) => b.count! - a.count!)
  const [query, find] = useState('')
  const shown = ranked.filter((m) =>
    [m.name, ...m.aliases].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const current = shown.find((m) => m.id === focus) ?? shown[0]
  const playable = ranked.filter((m) => m.count! > 0)
  function guess() {
    const index = Math.floor(Math.random() * playable.length)
    const offset = 1 + Math.floor(Math.random() * (playable.length - 1))
    set({ pair: [playable[index], playable[(index + offset) % playable.length]], time })
    window.scrollTo(0, 0)
  }
  if (attempt) {
    const { pair, guess: pick } = attempt
    const tie = pair[0].count === pair[1].count
    const winner = pair[pair[0].count! > pair[1].count! ? 0 : 1]
    return (
      <div className="solo">
        <h1>
          {!pick
            ? '哪一家收錄得多？'
            : tie
              ? '剛好一樣多！'
              : winner.id === pick
                ? '猜中了！'
                : '答案出乎意料嗎？'}
        </h1>
        <p>新文易數截至 {attempt.time} 前 24 小時的收錄量</p>
        <div className="duo">
          {pair.map((m) => (
            <button
              className="guess"
              key={m.id}
              aria-pressed={m.id === pick}
              disabled={!!pick}
              onClick={() => set({ ...attempt, guess: m.id })}
            >
              <MediaMark media={m} />
              {m.name}
              {pick && <strong>{fmt(m.count)}</strong>}
            </button>
          ))}
        </div>
        <div className="actions">
          <button onClick={() => set(undefined)}>回地圖</button>
          {pick && (
            <button className="primary" onClick={guess} disabled={playable.length < 2}>
              再猜一題
              <ArrowRight />
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <>
      <div className="mapping">
        <div>
          <h1>過去一天，哪家收錄得多？</h1>
          <p>{ranked.length} 家媒體，圓面積依新文易數收錄篇數縮放。篇數不代表政治傾向或閱聽人數。</p>
        </div>
        <button className="primary" disabled={playable.length < 2} onClick={guess}>
          猜猜哪家更多
          <ArrowRight />
        </button>
      </div>
      <div className="finder">
        <Search />
        <input
          aria-label="找一家媒體"
          placeholder="找一家媒體"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
      </div>
      {current ? (
        <>
          <div className="selected">
            <MediaMark media={current} />
            <b>{current.name}</b>
            <strong>{fmt(current.count)}</strong>第{' '}
            {1 + ranked.filter((m) => m.count! > current.count!).length} 名
            <button onClick={() => open(current.id)}>
              看讀者觀察
              <ArrowRight />
            </button>
          </div>
          <div className="bubbles">
            {shown.slice(0, expanded ? shown.length : 12).map((m) => (
              <button key={m.id} aria-pressed={m.id === current.id} onClick={() => select(m.id)}>
                <span className="field">
                  <span style={{ width: 100 * Math.sqrt(m.count! / Math.max(1, ranked[0].count!)) + '%' }} />
                  <MediaMark media={m} />
                </span>
                <b>{m.name}</b>
                <small>{fmt(m.count)}</small>
              </button>
            ))}
          </div>
          {shown.length > 12 && (
            <button onClick={() => expand(!expanded)}>
              {expanded ? '收起' : '顯示全部 ' + shown.length + ' 家'}
            </button>
          )}
        </>
      ) : (
        <p>找不到符合的媒體。</p>
      )}
      {all.length > ranked.length && <p>未提供篇數的媒體不列入排名。</p>}
    </>
  )
}

const draftKey = 'lean.private-tab.v1'
function loadDraft(period: string) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null')
    if (
      stored?.period !== period ||
      !Array.isArray(stored.ids) ||
      stored.ids.length < 2 ||
      stored.ids.length > 5 ||
      !roundHash(stored.ids)
    )
      return
    const answers: Answers = {}
    for (const item of ALL_MEDIA) {
      const choices = stored.answers[item.id]
      if (
        Array.isArray(choices) &&
        choices.length &&
        choices.length <= 4 &&
        choices.every((id) => OPTIONS.some((o) => o.id === id))
      )
        answers[item.id] = choices
    }
    return { answers, ids: stored.ids as string[] }
  } catch {
    return
  }
}
function App() {
  const dir = useDirectory(true)
  const [hash, navigate] = useState(location.hash)
  const [invitation, remember] = useState(0)
  const [history, recover] = useState<HistoryDraft>()
  const [period, change] = useState(observationPeriod())
  const [expired, markExpired] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null')
      return !!saved?.period && saved.period !== period
    } catch {
      return false
    }
  })
  const [lookup, setLookup] = useState({query:'', sequence:0})
  const tab = hash.startsWith('#/contribute/') || hash === '#friends' ? 0
    : hash === '#map' ? 2
    : live && hash === '#sources' ? 3
    : live && /^#guide(?:-|$)/.test(hash) ? 4
    : live && hash === '#news' ? 5 : 1
  useEffect(() => {
    function route() {
      const previous = live && previousPath(location.hash)
      if (previous) return location.replace(previous)
      navigate(location.hash)
      if (location.hash.startsWith('#/contribute/')) {
        recover(undefined)
        remember((n) => n + 1)
      }
      if (location.hash !== '#sources') setLookup({query:'', sequence:0})
      if (!location.hash.startsWith('#guide-')) window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', route)
    const timer = setInterval(() => {
      const today = observationPeriod()
      if (today !== period) {
        markExpired(true)
        save({})
        retain(false)
        change(today)
      }
    }, 10000)
    return () => {
      window.removeEventListener('hashchange', route)
      clearInterval(timer)
    }
  }, [period])
  useEffect(() => title(tabs[tab]), [tab])
  const [focus, focusOn] = useState<{id:string; annotate?:boolean}>({ id: '' })
  const home = () => focusOn({id:''})
  function annotate(id: string) {
    focusOn({id, annotate:true})
    location.hash = '#readers'
  }
  const [initial] = useState(() => loadDraft(period))
  const [answers, save] = useState<Answers>(initial?.answers ?? {})
  const [keep, retain] = useState(!!initial)
  const [fault, storageError] = useState(false)
  const [roster, updateRoster] = useState(initial?.ids ?? (live ? [] : defaultIds))
  useEffect(() => {
    try {
      if (keep) sessionStorage.setItem(draftKey, JSON.stringify({ period, answers, ids: roster }))
      else sessionStorage.removeItem(draftKey)
      storageError(false)
    } catch {
      storageError(true)
    }
  }, [keep, answers, period, roster])
  const [known, cache] = useState<readonly Media[]>(ALL_MEDIA)

  useEffect(() => {
    if (dir.data) cache(dir.media)
  }, [dir.media, dir.data])
  const catalog = dir.data ? dir.media : known
  // The roster and card parser use the same stable labels even if the
  // directory is temporarily offline or changes a display name mid-round.
  const ranked = dir.data?.ranking ? dir.media.flatMap(item=>ALL_MEDIA.filter(m=>m.id===item.id)) : []
  const all = (live ? ranked : ALL_MEDIA).map((m) => ({
    version: catalog.find((item) => item.id === m.id)?.version,
    ...m,
    count: dir.data?.media.find((r) => r.id === m.id)?.last24h ?? null,
  }))
  const time = dir.data
    ? new Date(dir.data.generatedAt).toLocaleString('zh-TW', {
        timeZone: 'Asia/Taipei',
        hour12: false,
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''
  return (
    <>
      {live ? <>
        <a className="live-skip" href="#content" onClick={event => {
          event.preventDefault()
          document.getElementById('content')?.focus()
        }}>跳至主要內容</a>
        <LiveHeader tab={tab} onHome={home} onSearch={query => {
          setLookup(prev=>({query,sequence:prev.sequence+1}))
          location.hash='#sources'
        }} />
      </> : <header className="site-header">
        <div className="site-header-row">
          <a href="#readers" aria-label="Lean">
            <Wordmark />
          </a>
          <nav className="site-nav">
            {tabs.map((t, i) => (
              <a key={t} href={paths[i]} aria-current={tab === i ? 'page' : undefined}>
                {t}
              </a>
            ))}
          </nav>
          <small>{time && '篇數 · 台北 ' + time + ' 更新'}</small>
        </div>
      </header>}
      <Directory.Provider value={dir}>
      <main className="live-main" id="content" tabIndex={-1}>
        {expired && tab === 0 && (
          <p role="status">
            台灣時間已跨日，上一輪草稿已清除。可用兩則聊天訊息找回對照。
            <button onClick={() => markExpired(false)}>知道了</button>
          </p>
        )}
        {tab < 4 && dir.error && (
          <p role="alert">
            {live ? '本期名單暫時讀不到，仍可撤回觀察。' : '篇數暫時讀不到，仍可比較或撤回觀察。'}<button onClick={dir.retry}>重試</button>
          </p>
        )}
        {live && tab < 4 && !dir.error && !all.length && <p role="status">正在核對本期新聞網站名單…</p>}
        {history && (
          <div hidden={tab !== 0}>
            <HistoryComparison {...history} period={period} close={() => recover(undefined)} />
          </div>
        )}
        <div hidden={tab !== 0 || !!history} key={invitation + ':' + period}>
          {!!all.length && <Friends
            recover={recover}
            all={all}
            period={period}
            answers={answers}
            save={save}
            roster={roster}
            updateRoster={updateRoster}
            keep={keep}
            retain={retain}
            fault={fault}
          />}
        </div>
        <NewsProvider enabled={live && (tab === 1 || tab === 5)}>
          <div hidden={tab !== 1}>
            <Readers key={period} all={all} answers={answers} save={save} focus={focus} active={tab===1} />
          </div>
          {tab === 5 && <>
            <h1 className="sr-only">新聞與同題報導</h1>
            <Headlines onMedia={all.length ? annotate : undefined} />
          </>}
        </NewsProvider>
        <div hidden={tab !== 2}>
          {!live && !dir.data && !dir.error && <p>正在讀取最新篇數…</p>}
          {dir.data && !!all.length && (
            <MapView key={dir.data.ranking?.version}
              all={all}
              time={time}
              open={(id) => {
                focusOn({ id })
                location.hash = '#readers'
              }}
            />
          )}
        </div>
        {tab === 3 && dir.data?.ranking && <div className="insights live-sources">
          <h1>來源對照</h1>
          <p><a href="/previous/#/insights" target="_blank" rel="noopener noreferrer">查詢各頻道指定日期的影片與新聞收錄量 ↗</a></p>
          <Traffic key={lookup.sequence} initialQuery={lookup.query} onMedia={annotate} />
        </div>}
        {tab === 4 && <LiveGuide />}
        {tab < 2 && <p className="draft-note">觀察期間　{period} · 朋友對照和讀者觀察共用本頁選項。已送出的回覆需另行撤回。</p>}
      </main>
      {live ? <LiveFooter tab={tab} onHome={home} /> :
        <footer className="local-notice">私人試用 · 只有按下送出的觀察會計入統計 · 篇數來源　新文易數 {time}</footer>}
      </Directory.Provider>
    </>
  )
}

const previous = live && previousPath(location.hash)
if (previous) location.replace(previous)
else createRoot(document.getElementById('root')!).render(<App />)
