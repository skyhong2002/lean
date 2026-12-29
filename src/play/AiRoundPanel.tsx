import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Eye, Sparkles } from 'lucide-react'
import { Logo, media } from './Logo'
import { type AiRound, type AiSource } from './aiTypes'
import { useSheetBack } from './useSheetBack'
import './AiRoundPanel.css'

const taipei = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Taipei',
})
const publisher = (source: AiSource) => media.find((m) => m.id === source.medium)

function Note({ source }: { source: AiSource }) {
  const outlet = publisher(source)
  return (
    <div className="air-note">
      <div className="air-source">
        {outlet && <Logo media={outlet} size={26} />}
        <b>{outlet?.name ?? source.medium}</b>
        <a className="pl-link" href={source.url} target="_blank" rel="noreferrer noopener">
          看原文 <ArrowUpRight size={15} />
        </a>
      </div>
      <small>
        {taipei.format(source.publishedAt)} · 新文易數收錄全文 {source.chars} 字
      </small>
      <p>{source.excerpt}</p>
    </div>
  )
}

function Quote({ text }: { text: string }) {
  return (
    <figure className="air-quote">
      <figcaption>原文節錄</figcaption>
      <blockquote>
        …<span>{text.replace(/[，、：；,:;\s]+$/u, '')}</span>
        {!/[。！？!?…]$/u.test(text) && '…'}
      </blockquote>
    </figure>
  )
}

type Props = { more?: () => void; round: AiRound; jump: (medium: string) => void; close: () => void }

export default function AiRoundPanel({ round, jump, close, more }: Props) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (now >= round.expiresAt) return
    const update = () => tick(Date.now())
    const refresh = window.setTimeout(
      update,
      Math.min(2_147_483_647, Math.max(0, round.expiresAt - Date.now())),
    )
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(refresh)
      document.removeEventListener('visibilitychange', update)
    }
  }, [round.expiresAt, now])

  const questions = [...round.questions].sort(
    (a, b) => Number(a.kind === 'attitude') - Number(b.kind === 'attitude'),
  )
  const [responses, record] = useState<string[]>([])
  const [choice, select] = useState<number>()
  const [reveal, show] = useState(false)
  const changed = round.sources.filter((s) => s.tone !== s.headlineTone)
  const [sourceIndex, pick] = useState(() =>
    Math.max(
      0,
      round.sources.findIndex((s) => s.tone !== s.headlineTone),
    ),
  )
  const [review, explain] = useState(false)
  const step = responses.length
  const task = questions[step]
  const title = useRef<HTMLHeadingElement>(null)
  const explanation = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (explanation.current) {
      explanation.current.focus({ preventScroll: true })
      explanation.current.scrollIntoView({ block: 'nearest' })
      return
    }
    title.current?.focus({ preventScroll: true })
    title.current?.closest('dialog')?.scrollTo(0, 0)
  }, [step, review, reveal])
  useLayoutEffect(() => {
    if (!more) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      more()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [more])
  useSheetBack(!!more, () => more?.())

  if (now >= round.expiresAt || Date.now() >= round.expiresAt || !round.sources.length || !questions.length) {
    return (
      <p role="status">
        目前沒有有效的加題。
        <button className="pl-link" onClick={close}>
          回到媒體作答
        </button>
      </p>
    )
  }
  const source = task ? round.sources.find((s) => s.id === task.sourceId) : round.sources[sourceIndex]
  if (!source) return <p role="status">找不到本題來源，請先回到媒體作答。</p>
  const { reading } = source
  const outlet = publisher(source)
  function advance() {
    record([...responses, choice === undefined ? '略過' : (task.options[choice] ?? '尚未決定')])
    select(undefined)
    explain(false)
  }
  return (
    <section className="air-panel">
      <div className="pl-row">
        <span className="air-badge">
          <Sparkles size={15} /> AI 草稿 · 待人工覆核
        </span>
        {more ? (
          <button className="pl-link" onClick={more}>
            <ArrowLeft size={16} aria-hidden /> 回主題清單
          </button>
        ) : (
          <small>本機試玩</small>
        )}
      </div>
      <h2 ref={title} tabIndex={-1}>
        {round.topic}
      </h2>
      <small>
        選材期間 {taipei.format(round.start)} – {taipei.format(round.end - 1)}（台北）
      </small>
      {task ? (
        <>
          <div className="pl-row air-stage">
            <b>{task.kind === 'quiz' ? '閱讀理解' : '你的觀察 · 沒有標準答案'}</b>
            <small>
              第 {step + 1} / {questions.length} 題
            </small>
          </div>
          <Note source={source} />
          <Quote text={task.quote} />
          <h3>{task.prompt}</h3>
          {review && task.kind === 'quiz' ? (
            <div className="air-explain" ref={explanation} role="group" aria-label="本題解釋" tabIndex={-1}>
              <p>你選了「{choice === undefined ? '略過' : task.options[choice]}」</p>
              <b>草稿參考答案 · {task.options[task.correct]}</b>
              <p>{task.explanation}</p>
            </div>
          ) : (
            <div role="group" aria-label={task.prompt} className="air-choices">
              {task.options.map((label, i) => (
                <button
                  key={i}
                  aria-pressed={choice === i}
                  onClick={() => select(choice === i ? undefined : i)}
                >
                  <span>{choice === i ? <Check size={16} /> : String.fromCharCode(65 + i)}</span>
                  {label}
                </button>
              ))}
            </div>
          )}
          <p className="pl-muted">加題回覆關閉即清除，不列入媒體作答或圖卡。</p>
          <div className="pl-foot air-actions">
            {!review && (
              <button
                className="pl-link"
                onClick={() => {
                  select(undefined)
                  if (task.kind === 'quiz') explain(true)
                  else record([...responses, '略過'])
                }}
              >
                {task.kind === 'quiz' ? '略過看解釋' : '略過'}
              </button>
            )}
            <button
              className="pl-btn pl-main"
              disabled={!review && choice === undefined}
              onClick={() => (!review && task.kind === 'quiz' ? explain(true) : advance())}
            >
              {!review && task.kind === 'quiz'
                ? '看解釋'
                : step + 1 === questions.length
                  ? '完成加題'
                  : '下一題'}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : !reveal ? (
        <>
          <h3>你怎麼看？</h3>
          {questions.map((q, i) => (
            <div key={i} className="air-summary">
              <small>
                {q.kind === 'quiz' ? '理解題' : '觀察題'} · {q.prompt}
              </small>
              <p>{responses[i]}</p>
              {q.kind === 'attitude' && <Quote text={q.quote} />}
            </div>
          ))}
          <p>
            想看看 AI 怎麼讀這 {round.sources.length}{' '}
            篇報導嗎？判讀只針對這次選材，不能推論整家媒體或你的政治立場。
          </p>
          <button className="pl-btn pl-main" onClick={() => show(true)}>
            <Eye size={17} />
            逐家對照 AI 判讀
          </button>
          <button className="pl-link" onClick={close}>
            直接回到媒體作答
          </button>
        </>
      ) : (
        <>
          <h3>
            {round.sources.length} 篇中有 {changed.length} 篇判讀改變
          </h3>
          <small>
            點媒體看同一篇報導的兩次判讀。{changed.length > 0 && '標有「變」的是判讀不同的報導。'}
          </small>
          <div className="air-publishers" role="group" aria-label="切換報導">
            {round.sources.map((s, i) => {
              const m = publisher(s)
              return (
                <button key={s.id} aria-pressed={sourceIndex === i} onClick={() => pick(i)}>
                  {m && <Logo media={m} size={22} />}
                  {m?.name ?? s.medium}
                  {s.headlineTone !== s.tone && <small className="air-diff">變</small>}
                </button>
              )
            })}
          </div>
          <div aria-live="polite">
            <Note source={source} />
            <div className="air-explain">
              <small>報導對「{round.target}」的呈現</small>
              <p className="air-comparison">
                <span>
                  只看標題
                  <br />
                  <b>{source.headlineTone}</b>
                </span>
                <ArrowRight size={18} />
                <span>
                  讀完全文
                  <br />
                  <b>{source.tone}</b>
                </span>
              </p>
              {reading.status === 'unknown' ? (
                <p>{reading.reason}</p>
              ) : (
                <>
                  <p>{reading.finding}</p>
                  <Quote text={reading.quote} />
                </>
              )}
            </div>
          </div>
          <p className="pl-muted">
            同一模型分開讀標題和正文，判讀改變不代表更準。受訪者的說法與媒體的觀點可能不同，請勿用單篇推論媒體整體立場。
          </p>
          <small>{taipei.format(round.generatedAt)} AI 生成草稿</small>
          <div className="pl-foot air-actions">
            <button className="pl-link" onClick={close}>
              返回
            </button>
            {outlet && (
              <button className="pl-btn pl-main" onClick={() => jump(outlet.id)}>
                填寫{outlet.name}整體印象 <ArrowRight size={16} />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
