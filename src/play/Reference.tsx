import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { references, type Article, inPeriod } from './feeds'
import { bundle } from './Logo'
import { type Media } from '../model'
import { youtubeUrl } from '../insights/rankedChannels'

const stamp = (date: string) =>
  new Date(date).toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
// Prefer explicit civic topics in the headline over incidental matches
// in tags and descriptions. Use only one source query for each list.
// No party names, people, or inferred positions are used to select stories.
const civicHeadline =
  /立法院|立院|立委|國會|黨團|預算|修法|法案|三讀|朝野|政院|行政院|總統|選舉|大選|補選|議會|議長|選民|民調|政黨|執政|在野|政策|內閣|政見/
const external = { target: '_blank', rel: 'noopener noreferrer' }
function reveal(event: SyntheticEvent<HTMLDetailsElement>) {
  const section = event.currentTarget
  if (section.open) section.scrollIntoView({ block: 'nearest' })
}

function articleLink(a: Article) {
  return (
    <a className="pl-article" key={a.url} href={a.url} {...external}>
      <small>
        {stamp(a.publishedAt)} {a.datePending ? '收錄' : '刊登'} ·{' '}
        {a.credit === 'Yahoo即時新聞' && a.credit + ' · '}開原文 <ArrowUpRight size={13} />
      </small>
      {a.title.replace(/\uFFFD+$/u, '…')}
    </a>
  )
}
export function Reference({
  item,
  close,
  period,
  skip,
}: {
  item: Media
  period: string
  close: () => void
  skip?: () => void
}) {
  const { id } = item
  const row = bundle.rows.find((row) => row.id === id)!
  const eligible = (source: typeof row.politics) =>
    inPeriod(source, period).filter((a) => {
      // A Yahoo brand match can also return its separate finance site.
      if (
        id === 'yahoo' &&
        (a.credit === 'changed' || new URL(a.url).hostname !== new URL(item.url).hostname)
      )
        return false
      const title = a.title.trim()
      if (
        item.scope.includes('自行採編') &&
        /^[【［「]?\s*(?:新聞稿|(?:共同|聯合)?聲明(?:稿)?|轉載|來稿照登|讀者來稿)\s*[：:｜|】］」／/]/.test(
          title,
        )
      )
        return false
      return (
        !item.scope.includes('投書') ||
        !/^[【［「]?(?:觀點|讀者|自由廣場|民意論壇|名家)?投書\s*[：:｜|】］」／/]/.test(title)
      )
    })
  const cached = (q: string) =>
    q === '立院'
      ? (row.legislature ?? null)
      : q === '立委'
        ? (row.lawmaker ?? null)
        : q === '政治'
          ? row.politics
          : row.reference
  const preset = ['立院', '立委', '政治', '']
  // A search may match an entertainment story via its description or tags.
  // Limit the opening list, leaving the reader's own search unabridged.
  const [initial] = useState(
    () => preset.find((q) => eligible(cached(q)).some((a) => !a.entertainment)) ?? '立院',
  )
  const [custom, setCustom] = useState(false)
  const [data, set] = useState(cached(initial))
  const [query, type] = useState(initial)
  const [filter, filterBy] = useState(initial)
  const [status, report] = useState('')
  const summary = useRef<HTMLElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const searchPanel = useRef<HTMLDetailsElement>(null)
  useLayoutEffect(() => {
    const panel = searchPanel.current
    const dialog = panel?.closest('dialog')
    if (!panel || !dialog) return
    function collapse(event: KeyboardEvent) {
      if (!panel?.open || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      panel.open = false
      panel.querySelector('summary')?.focus()
    }
    dialog.addEventListener('keydown', collapse)
    return () => dialog.removeEventListener('keydown', collapse)
  }, [])
  const updated = status === '已更新報導'
  useLayoutEffect(() => {
    if (updated) {
      if (searchPanel.current) searchPanel.current.open = false
      summary.current?.focus({ preventScroll: true })
      summary.current?.closest('.pl-news')?.scrollTo(0, 0)
    } else if (status) notice.current?.scrollIntoView({ block: 'center' })
  }, [status, updated])
  const [from, to] = period.replaceAll('/', '-').split(' – ')
  // A search hit is not an article category. Preserve chronological order.
  const available = eligible(data)
    .filter((a) => custom || !a.entertainment)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .filter(
      (article, index, all) =>
        all.findIndex((other) => other.url === article.url || other.title.trim() === article.title.trim()) ===
        index,
    )
  const focused = custom || !filter ? [] : available.filter((a) => civicHeadline.test(a.title))
  const articles = (focused.length ? focused : available).slice(0, custom ? 5 : 3)
  // Within the same recent selection, show direct title matches first.
  if (!custom && filter)
    articles.sort((a, b) => Number(b.title.includes(filter)) - Number(a.title.includes(filter)))
  const heading = !filter
    ? '近期報導（不限主題）'
    : custom
      ? '搜尋「' + filter + '」'
      : focused.length
        ? '議政相關'
        : '近期報導'
  const busy = status === '讀取中…'
  function restore() {
    type(initial)
    setCustom(false)
    filterBy(initial)
    set(cached(initial))
    report('')
    if (searchPanel.current) searchPanel.current.open = false
    summary.current?.focus({ preventScroll: true })
    summary.current?.closest('.pl-news')?.scrollTo(0, 0)
  }
  async function update(q: string, manualSearch = false) {
    report('讀取中…')
    try {
      const result = await references(id, q)
      if (id === 'yahoo') {
        const known = row.legislature?.articles ?? []
        for (const a of result.articles) {
          a.credit = known.find(
            (old) => old.url === a.url && old.title === a.title && old.publishedAt === a.publishedAt,
          )?.credit
        }
      }
      if (!q) row.reference = result
      if (q === '立委') row.lawmaker = result
      if (q === '政治') row.politics = result
      if (q === '立院') row.legislature = result
      set(result)
      setCustom(manualSearch || custom)
      filterBy(q)
      report('已更新報導')
    } catch {
      report('目前無法連線，仍保留原本的內容。')
    }
  }
  return (
    <>
      <div className="pl-news">
        <p className="pl-feed-note">
          <b>參考範圍</b>　{item.scope}
        </p>
        <div className="pl-feed-info">
          <small className="pl-sort" role="status" tabIndex={-1} ref={summary}>
            {updated && <strong>已更新報導 · </strong>}
            <span>
              報導期間 {from.slice(5).replace('-', '/')}–{to.slice(5).replace('-', '/')}
            </span>
            <span>
              新文易數
              {data && ` · 取得於 ${stamp(data.fetchedAt)}`}
            </span>
          </small>
          <details
            ref={searchPanel}
            className="pl-search-news"
            onToggle={(e) => {
              const details = e.currentTarget
              if (details.open) details.querySelector('input')?.focus({ preventScroll: true })
            }}
          >
            <summary aria-label="搜尋與更新報導">
              <Search size={16} aria-hidden /> <span>搜尋</span>
              <span>收合</span>
            </summary>
            <form
              className="pl-find"
              onSubmit={(e) => {
                e.preventDefault()
                void update(query.trim(), true)
              }}
            >
              <input
                aria-label="報導關鍵字"
                type="search"
                placeholder="找議題，例如「國會」"
                maxLength={60}
                value={query}
                onChange={(e) => type(e.target.value)}
              />
              <button disabled={busy} className="pl-btn">
                <Search size={16} />
                搜尋
              </button>
            </form>
            <div className="pl-update" role="status" ref={notice}>
              {!updated && status}
            </div>
            <small>
              {!custom && filter ? '預設搜尋「' + filter + '」，優先列出議政相關標題。' : ''}
              關鍵字也比對摘要和標籤。搜尋或更新只傳送媒體與關鍵字到新文易數。
            </small>
            <div className="pl-row">
              <small>只列 {period} 的報導</small>
              <button
                className="pl-link"
                disabled={busy}
                onClick={() => {
                  type(filter)
                  void update(filter)
                }}
              >
                <RefreshCw size={15} />
                更新報導
              </button>
            </div>
          </details>
        </div>
        <div className="pl-source-note">
          <b>
            {heading} <small>列出 {articles.length} 篇</small>
          </b>
          {custom ? (
            <button className="pl-link" disabled={busy} onClick={restore}>
              回原列表
            </button>
          ) : !filter ? (
            <span>關鍵字查無可用結果</span>
          ) : id === 'yahoo' && articles.length > 0 && articles.every((a) => a.credit === 'Yahoo即時新聞') ? (
            <span>依原站署名</span>
          ) : null}
        </div>
        <div className="pl-stories">{articles.map(articleLink)}</div>
        {!articles.length && (
          <p>
            {inPeriod(data, period).length
              ? `沒有可參考的報導。已排除 ${inPeriod(data, period).length} 篇不符合觀察範圍的文章。`
              : data?.articles.length
                ? '本機報導已超出觀察期間，請連線更新。'
                : data
                  ? '本次查無符合的報導。'
                  : '尚無本機報導，請連線更新。'}
          </p>
        )}
        {!articles.length && skip && (
          <button className="pl-btn pl-skip-reference" onClick={skip}>
            略過這家
          </button>
        )}
        <a className="pl-link" href={'https://tag.observe.tw/media/' + id + '/'} {...external}>
          到新文易數看更多 <ArrowUpRight size={15} />
        </a>
        {!!bundle.channels[id]?.length && (
          <details className="pl-detail pl-video" onToggle={reveal}>
            <summary>YouTube · {bundle.channels[id].length} 個頻道</summary>
            {bundle.channels[id].map((channel) => (
              <div key={channel.youtubeId}>
                <a
                  className="pl-link"
                  {...external}
                  href={youtubeUrl(channel)}
                  aria-label={channel.title + ' · YouTube'}
                >
                  {channel.title} <ArrowUpRight size={15} aria-hidden />
                </a>
                {channel.id ? (
                  <a
                    className="pl-link"
                    {...external}
                    aria-label={channel.title + ' · 近 28 天影片（有影儀表板）'}
                    href={
                      'https://youtube.observe.tw/videos?' +
                      new URLSearchParams({ channelId: channel.id, from, to })
                    }
                  >
                    近 28 天影片 <ArrowUpRight size={15} aria-hidden />
                  </a>
                ) : (
                  <small>有影目錄暫查不到此頻道。</small>
                )}
                {channel.note && <small>{channel.note}</small>}
              </div>
            ))}
          </details>
        )}
      </div>
      <div className="pl-foot">
        <button className="pl-btn pl-main" onClick={close}>
          回到作答
        </button>
      </div>
    </>
  )
}
