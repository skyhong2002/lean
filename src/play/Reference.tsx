import { useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import {
  Newspaper,
  ArrowUpRight,
  RefreshCw,
  Search,
  Columns2,
  TextAlignStart,
  ArrowLeft,
  ChevronDown,
} from 'lucide-react'
import {
  inScope,
  commonHeadlineTerm,
  reportSummary,
  variedReports,
  civicHeadline,
  references,
  type Article,
  type Bundle,
  inPeriod,
  within,
} from './feeds'
import { bundle, Logo, media } from './Logo'
import { liveReports, searchReports } from './liveReports'
import { labels, type Point, type Ratings } from './scale'
import { type Media } from '../model'
import { tierColors, tierLabels } from './tierPoster'
import { youtubeUrl } from '../insights/rankedChannels'

const production = import.meta.env.MODE === 'production-play'
const snapshot = { status: () => 'ready' as const, subscribe: () => () => {} }
const outlets = new Set(media.map((m) => m.id))
type Row = Bundle['rows'][number]

const stamp = (date: string) =>
  new Date(date).toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
const external = { target: '_blank', rel: 'noopener noreferrer' }
function reveal(event: SyntheticEvent<HTMLDetailsElement>) {
  const section = event.currentTarget
  if (section.open) section.scrollIntoView({ block: 'nearest' })
}

function marked(title: string, term?: string) {
  if (!term) return title
  const at = title.toLowerCase().indexOf(term.toLowerCase())
  if (at < 0) return title
  return (
    <>
      {title.slice(0, at)}
      <mark data-short={term.length <= 5}>{title.slice(at, at + term.length)}</mark>
      {title.slice(at + term.length)}
    </>
  )
}

function matchingOutlet(id: string, title: string, period: string) {
  return bundle.rows.find(
    (row, index) =>
      row.id !== id &&
      [row.legislature, row.lawmaker, row.politics, row.reference].some((group) =>
        group?.articles.some(
          (other) =>
            other.title.trim() === title.trim() &&
            within(other.publishedAt, period) &&
            inScope(media[index], other),
        ),
      ),
  )
}

function Story({
  article: a,
  lead,
  query,
  period,
  id,
}: {
  article: Article
  lead: boolean
  query?: string
  period: string
  id: string
}) {
  const duplicate = matchingOutlet(id, a.title, period)
  const related = a.related ?? []
  const excerpt = a.excerpt && a.excerpt.expiresAt > Date.now() ? a.excerpt.text : undefined
  const summary = a.summary ?? excerpt
  const inSummary =
    query &&
    !a.title.toLowerCase().includes(query.toLowerCase()) &&
    summary?.toLowerCase().includes(query.toLowerCase())
  const [show, display] = useState<'compare' | 'abstract' | null>(
    inSummary
      ? 'abstract'
      : !query &&
          lead &&
          related.length &&
          !window.matchMedia('(max-height: 700px) and (max-width: 959px)').matches
        ? 'compare'
        : null,
  )
  const controls = useRef<HTMLDivElement>(null)
  const openedAt = useRef<number | undefined>(undefined)
  const [long, setLong] = useState(false)
  function toggle(section: 'abstract' | 'compare') {
    if (openedAt.current === undefined) openedAt.current = controls.current?.closest('.pl-news')?.scrollTop
    setLong(false)
    display(show === section ? null : section)
  }
  useLayoutEffect(() => {
    if (openedAt.current === undefined || !controls.current) return
    const root = controls.current.closest('.pl-news')
    if (!root) return
    if (!show) {
      // A story further down the sheet may have moved as the text expanded.
      // Restore the same tap target, including when using the end-of-text button.
      root.scrollTop = openedAt.current
      openedAt.current = undefined
      return
    }
    const panel = controls.current.nextElementSibling
    if (!panel) return
    const box = root.getBoundingClientRect()
    const detail = panel.getBoundingClientRect()
    const cutoff = box.bottom - 12
    // Show the complete excerpt when it fits beside the fixed answer bar.
    // For longer text keep its beginning and the disclosure control in view.
    const toolsTop = controls.current.getBoundingClientRect().top - box.top
    const title = controls.current.previousElementSibling?.querySelector('.rp-copy b')
    const titleTop = title ? title.getBoundingClientRect().top - box.top - 6 : toolsTop
    if (show === 'abstract') {
      const delta = Math.min(Math.max(0, detail.bottom - cutoff), toolsTop)
      // Keep the headline with the beginning of a long second or third
      // story. A single tap at the end returns to the original headline.
      const needsReturn = delta > 80 || detail.height > box.height - 56
      if (needsReturn) setLong(true)
      root.scrollTop += needsReturn && titleTop > 0 ? Math.min(delta, titleTop) : delta
    } else {
      // Returning from a long excerpt should bring the reference title back
      // alongside the first peer, even when that means scrolling upward.
      const peer = panel.firstElementChild?.getBoundingClientRect() ?? detail
      // Keep the lead headline and as many whole comparisons together as fit.
      const target = [...panel.children]
        .map((row) => row.getBoundingClientRect().bottom)
        .filter((bottom) => bottom - cutoff <= titleTop)
        .at(-1)
      const reveal = (target ?? Math.min(peer.bottom, detail.top + 160)) - cutoff
      root.scrollTop += Math.min(Math.max(Math.min(0, titleTop), reveal), toolsTop)
    }
  }, [show])
  const comparing = show === 'compare'
  const common = !query && comparing ? commonHeadlineTerm(a.title, related) : undefined
  const title = a.title.replace(/\uFFFD+$/u, '…')
  const [broken, fail] = useState(false)
  const picture = !broken && a.thumbnail
  return (
    <article className="rp-story" data-lead={lead}>
      <a className="pl-article" data-photo={!!picture} href={a.url} {...external}>
        {picture && (
          <img
            className="rp-photo"
            alt=""
            src={picture}
            onError={() => fail(true)}
            onLoad={({ currentTarget: img }) => {
              img.toggleAttribute('data-small', img.naturalWidth < 320)
            }}
          />
        )}
        <span className="rp-copy">
          <small>
            {stamp(a.publishedAt)} {a.datePending ? '收錄' : '刊登'}
            {a.credit === 'Yahoo即時新聞' && ' · ' + a.credit}
            {duplicate && <span> · 與{duplicate.name}同標題</span>}
          </small>
          <b>
            {marked(title, query || common)} <ArrowUpRight size={14} aria-label="開原文" />
          </b>
        </span>
      </a>
      {(!!related.length || summary) && (
        <div className="rp-tools" ref={controls}>
          {!!related.length && (
            <button aria-expanded={comparing} onClick={() => toggle('compare')}>
              <Columns2 size={16} />
              同議題 · {related.length} 家<ChevronDown size={14} />
            </button>
          )}
          {summary && (
            <button
              className="rp-expand"
              aria-expanded={show === 'abstract'}
              onClick={() => toggle('abstract')}
            >
              <TextAlignStart size={16} />
              {a.summary ? '看摘要' : '看摘句'}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      )}
      {comparing && (
        <div className="rp-others">
          {related.map((r) => {
            const other = media.find((m) => m.id === r.media)!
            return (
              <a key={r.url} href={r.url} {...external}>
                <span>
                  <Logo media={other} size={18} />
                  <b>{other.name}</b>
                  <time>{stamp(r.publishedAt)}</time>
                </span>
                {marked(r.title, common)} <ArrowUpRight size={13} aria-hidden />
              </a>
            )
          })}
        </div>
      )}
      {show === 'abstract' && summary && (
        <div className="rp-abstract">
          <b>{a.summary ? '原站摘要' : '原文摘句'}</b>
          {marked(
            a.summary ? summary.replace(/^(記者[^。\s]{1,12}／[^。\s]{1,8}報導)(?=\S)/u, '$1　') : summary,
            query,
          )}
          {long && (
            <button
              className="pl-link rp-collapse"
              onClick={() => {
                controls.current
                  ?.querySelector<HTMLButtonElement>('.rp-expand')
                  ?.focus({ preventScroll: true })
                toggle('abstract')
              }}
            >
              收合 <ChevronDown size={14} aria-hidden />
            </button>
          )}
        </div>
      )}
    </article>
  )
}
function useSource(item: Media, period: string, preview = false) {
  const { id } = item
  const row = bundle.rows.find((row) => row.id === id)!
  const source = production ? liveReports(row) : snapshot
  const state = useSyncExternalStore(
    preview && 'preview' in source ? source.preview : source.subscribe,
    source.status,
  )
  const eligible = (source: typeof row.politics) =>
    inPeriod(source, period)
      .filter((a) => inScope(item, a))
      .map((a) => ({
        ...a,
        summary: reportSummary(a.title, a.summary),
        thumbnail: !production || a.thumbnail?.startsWith('/media/report/') ? a.thumbnail : undefined,
        related: a.related?.filter(
          (r) => r.media !== id && outlets.has(r.media) && within(r.publishedAt, period),
        ),
      }))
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
  const initial = () => preset.find((q) => eligible(cached(q)).some((a) => !a.entertainment)) ?? '立院'
  return { row, eligible, preset, cached, initial, state }
}

function selectReports(id: string, items: Article[], filter: string, period: string, custom = false) {
  // A search hit is not an article category. Preserve chronological order.
  const available = items
    .filter((a) => custom || !a.entertainment)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .filter(
      (article, index, all) =>
        all.findIndex((other) => other.url === article.url || other.title.trim() === article.title.trim()) ===
        index,
    )
  const focused = custom || !filter ? [] : available.filter((a) => civicHeadline.test(a.title))
  const articles = custom ? available.slice(0, 5) : variedReports(focused.length ? focused : available)
  // Prefer a usable side-by-side comparison within the existing shortlist.
  // Keep explicit reader searches chronological.
  if (!custom) {
    // A repeated headline offers little contrast. If all three are shared,
    // lead with a policy story even when a lighter item has peer coverage.
    const score = (a: Article) => {
      const shared = matchingOutlet(id, a.title, period)
      const policy = /預算|審議|草案|修法|法案|三讀|政策|政見|選舉|罷免|公投/.test(a.title)
      const compare = a.related?.length
      return (
        (shared ? (policy ? 8 : 0) : 16) +
        (compare ? 4 : 0) +
        (a.thumbnail ? 2 : 0) +
        Number(a.title.includes(filter))
      )
    }
    articles.sort((a, b) => score(b) - score(a))
  }
  return articles
}

// The preview and report sheet subscribe to the same outlet and ordering.
export function ReportMark({ item, period }: { item: Media; period: string }) {
  const source = useSource(item, period, true)
  const q = source.initial()
  const data = source.cached(q)
  const articles = selectReports(item.id, source.eligible(data), q, period)
  return <ReportPhotos key={item.id + data?.fetchedAt} articles={articles} />
}

function ReportPhotos({ articles }: { articles: Article[] }) {
  const [broken, fail] = useState<string[]>([])
  const photos = articles.filter((a) => a.thumbnail && !broken.includes(a.url)).slice(0, 2)
  return photos.length ? (
    <span className="rp-mark" aria-hidden>
      {production && <Newspaper size={16} />}
      {photos.map((a) => (
        <img
          key={a.url}
          src={a.thumbnail}
          onLoad={(e) => {
            e.currentTarget.dataset.ready = 'true'
          }}
          alt=""
          draggable={false}
          onError={() => fail((previous) => [...previous, a.url])}
        />
      ))}
    </span>
  ) : (
    <Newspaper size={16} aria-hidden />
  )
}

async function snapshotLookup(row: Row, q: string) {
  const { id } = row
  const result = await references(id, q)
  // Only carry local evidence across an exact match, never load publisher images on a reader's device.
  for (const a of result.articles) {
    const known = [row.legislature, row.lawmaker, row.politics, row.reference]
      .flatMap((g) => g?.articles ?? [])
      .find(
        (old) =>
          a.id &&
          a.id === old.id &&
          old.url === a.url &&
          old.title === a.title &&
          old.publishedAt === a.publishedAt,
      )
    if (known) {
      a.related = known.related
      if (!a.summary) a.excerpt = known.excerpt
      if (a.image && a.image === known.image) a.thumbnail = known.thumbnail
    }
  }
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
  return result
}

type ReferenceProps = {
  tier?: { level?: number; assign: (level: number) => void }
  current?: Ratings[string]
  answer?: (point: Point) => void
  returnLabel?: string
  item: Media
  period: string
  skip?: () => void
} & ({ inline: true; close?: never } | { inline?: false; close: () => void })

export function ReportRail({ item, period }: { item: Media; period: string }) {
  return (
    <aside className="pl-rail" aria-label={item.name + '的報導'}>
      <Reference item={item} period={period} inline />
    </aside>
  )
}

// The two games share a single visible report search on wide screens.
export function openReportSearch() {
  const panel = document.querySelector<HTMLDetailsElement>('.pl-rail .pl-search-news')
  if (!panel) return
  // On first open, onToggle focuses and selects the default query together.
  // Focusing earlier would let the delayed selection overwrite the first keystroke.
  if (panel.open) panel.querySelector('input')?.focus()
  else panel.open = true
  panel.scrollIntoView({ block: 'nearest' })
}

export function Reference(props: ReferenceProps) {
  return <ReportSheet key={props.item.id} {...props} />
}

function ReportSheet({
  item,
  close,
  period,
  skip,
  inline = false,
  returnLabel = '回到作答',
  answer,
  current,
  tier,
}: ReferenceProps) {
  const { id } = item
  // Auto-visible reports share the card preview delay, so rapidly passing
  // outlets do not exhaust the upstream request budget.
  const { row, eligible, preset, cached, initial: first, state } = useSource(item, period, inline)
  const [showChannels, setShowChannels] = useState(false)
  const [original] = useState(first)
  const initial = production ? first() : original
  const [search, setSearch] = useState<{
    kind: 'local' | 'online'
    q: string
    data: NonNullable<Row['reference']>
  }>()
  const offline = !production && location.protocol === 'file:'
  const custom = !!search
  const local = search?.kind === 'local'
  const filter = search?.q ?? initial
  const data = search?.data ?? cached(initial)
  const latestLookup = useRef<typeof data>(null)
  const [input, type] = useState<string>()
  const query = input ?? filter
  const [status, report] = useState('')
  const summary = useRef<HTMLElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const searchPanel = useRef<HTMLDetailsElement>(null)
  useLayoutEffect(() => {
    const panel = searchPanel.current
    const dialog = panel?.closest<HTMLElement>('dialog,.pl-rail')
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
  const busy = status === '讀取中…'
  function showResults() {
    if (searchPanel.current) searchPanel.current.open = false
    summary.current?.focus({ preventScroll: true })
    summary.current?.closest('.pl-news')?.scrollTo(0, 0)
  }
  useLayoutEffect(() => {
    if (updated) showResults()
    else if (status) {
      const panel = searchPanel.current
      if (!panel) return
      // Starting a lookup from the empty state hides its own button.
      // Restore the keyboard target without reopening a dismissed search
      // or stealing focus from a reader who has moved on.
      if (busy) panel.open = true
      if (!panel.open) return
      if (document.activeElement === document.body)
        panel.querySelector<HTMLButtonElement>('.rp-online button')?.focus({ preventScroll: true })
      notice.current?.scrollIntoView({ block: 'center' })
    }
  }, [status, updated, busy])
  const [from, to] = period.replaceAll('/', '-').split(' – ')
  const dates = from.slice(5).replace('-', '/') + '–' + to.slice(5).replace('-', '/')
  const articles = selectReports(id, eligible(data), filter, period, custom)
  const loading = !custom && state === 'loading'
  const failed = !custom && state === 'error'
  const pending = !articles.length && (loading || failed)
  const heading = !filter
    ? '近期報導（不限主題）'
    : custom
      ? '搜尋「' + filter + '」'
      : '「' + filter + '」相關'
  function emptyMessage() {
    if (production)
      return custom ? '本次查無符合的報導。' : '目前沒有可用的報導，可稍後更新或搜尋其他關鍵字。'
    if (local) return '本機查無符合的報導。'
    const count = inPeriod(data, period).length
    if (count) return `沒有可參考的報導。已排除 ${count} 篇不符合觀察範圍的文章。`
    if (data?.articles.length) return '本機報導已超出觀察期間，請連線搜尋。'
    return data ? '本次查無符合的報導。' : '尚無本機報導，請連線搜尋。'
  }
  function restore(preview = false) {
    if (!preview) type(undefined)
    setSearch(undefined)
    report('')
    if (!preview) showResults()
  }
  function searchLocal(value: string, preview = false) {
    const q = value.trim()
    if (!q) return restore(preview)
    const articles = [latestLookup.current, ...preset.map(cached)].flatMap(eligible).filter((a) => {
      const excerpt = a.excerpt && a.excerpt.expiresAt > Date.now() ? a.excerpt.text : ''
      return [a.title, a.summary, excerpt].some((text) => text?.toLowerCase().includes(q.toLowerCase()))
    })
    setSearch({ kind: 'local', q, data: { articles, fetchedAt: bundle.fetchedAt } })
    report('')
    if (preview) return
    if (articles.length) showResults()
    else searchPanel.current?.querySelector('input')?.focus()
  }
  async function update(q: string, manualSearch = false) {
    report('讀取中…')
    try {
      if (production && !manualSearch && !custom) {
        const ok = await liveReports(row).reload()
        type(undefined)
        report(ok ? '已更新報導' : '')
        return
      }
      const result = production ? await searchReports(id, q) : await snapshotLookup(row, q)
      latestLookup.current = result
      if (manualSearch || custom) setSearch({ kind: 'online', q, data: result })
      report('已更新報導')
    } catch {
      report(
        articles.length
          ? '目前無法連線，仍保留原本的內容。'
          : custom
            ? '目前無法連線，請稍後再試或回原列表。'
            : '目前無法連線，請稍後再試。',
      )
    }
  }
  const channels = bundle.channels[id] ?? []
  const channelLinks = channels.map((channel) => (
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
  ))
  return (
    <>
      <div className="pl-news">
        {inline && (
          <div className="rp-deskhead">
            <a href={item.url} {...external} aria-label={item.name + '官網'}>
              <Logo media={item} size={30} />
              <strong>{item.name}</strong>
              <ArrowUpRight size={16} aria-hidden />
            </a>
            {channels.length > 0 && (
              <button
                className="pl-link"
                aria-expanded={showChannels}
                onClick={() => setShowChannels(!showChannels)}
              >
                YouTube · {channels.length}
                <span className="pl-sr">個頻道</span>
                <ChevronDown size={16} aria-hidden />
              </button>
            )}
          </div>
        )}
        {inline && showChannels && <div className="pl-video">{channelLinks}</div>}
        <div className="pl-feed-info">
          <div className="pl-source-note">
            <b>
              <span>{pending ? '近期報導' : heading}</span>{' '}
              {!pending && <small>列出 {articles.length} 篇</small>}
            </b>
            {custom ? (
              <button className="pl-link" disabled={busy} onClick={() => restore()}>
                回原列表
              </button>
            ) : !filter ? (
              <span>關鍵字查無可用結果</span>
            ) : id === 'yahoo' &&
              articles.length > 0 &&
              articles.every((a) => a.credit === 'Yahoo即時新聞') ? (
              <span>依原站署名</span>
            ) : null}
          </div>

          <small className="pl-sort" role="status" tabIndex={-1} ref={summary}>
            {local ? <strong>本機搜尋</strong> : updated && <strong>{status}</strong>}
            <span aria-hidden>
              {local || updated ? ' ' : ''}
              {dates}
            </span>
            <span className="pl-sr">報導期間 {dates}</span>
            <span className="pl-sr">新文易數{data && !local && ` · 取得於 ${stamp(data.fetchedAt)}`}</span>
          </small>
          <details
            ref={searchPanel}
            className="pl-search-news"
            onToggle={(e) => {
              const details = e.currentTarget
              if (!details.open) return
              const field = details.querySelector('input')
              field?.focus({ preventScroll: true })
              if (!custom) field?.select()
            }}
          >
            <summary>
              <Search size={16} aria-hidden />{' '}
              <span>
                搜尋<span className="pl-sr">與更新報導</span>
              </span>
              <span>
                收合<span className="pl-sr">搜尋</span>
              </span>
            </summary>
            <form
              className="pl-find"
              onSubmit={(e) => {
                e.preventDefault()
                if (busy) return
                if (offline) searchLocal(query)
                else void update(query.trim(), true)
              }}
            >
              <input
                aria-label="報導關鍵字"
                type="search"
                placeholder={offline ? '篩選本機報導' : '找議題，例如「國會」'}
                enterKeyHint="search"
                maxLength={60}
                value={query}
                readOnly={busy}
                onChange={(e) => {
                  type(e.target.value)
                  if (offline) searchLocal(e.target.value, true)
                }}
              />
              {!offline && (
                <button disabled={busy} className="pl-btn">
                  <Search size={16} /> 搜尋
                </button>
              )}
            </form>
            <div className="pl-update" role="status" ref={notice}>
              {!updated && (status || (local && !articles.length ? '本機查無結果，可連線搜尋。' : ''))}
            </div>
            {offline ? (
              <div className="pl-row rp-online">
                <small>
                  {custom || !filter ? '本機即時篩選' : '預設搜尋「' + filter + '」'} ·
                  連線只傳媒體與關鍵字給新文易數
                </small>
                <button
                  className={local && !articles.length ? 'pl-btn pl-main' : 'pl-link'}
                  aria-disabled={busy}
                  onClick={() => {
                    if (!busy) void update(query.trim(), custom || query.trim() !== filter)
                  }}
                >
                  <Search size={16} /> 連線搜尋
                </button>
              </div>
            ) : (
              <>
                <small>
                  {!custom && filter ? '預設搜尋「' + filter + '」，優先列出議政相關標題。' : ''}
                  關鍵字也比對摘要和標籤。
                  {production
                    ? '搜尋時由本站向新文易數查詢媒體與關鍵字。'
                    : '搜尋時只傳媒體與關鍵字到新文易數。'}
                </small>
                <div className="pl-row">
                  <small>只列 {period} 的報導</small>
                  <button
                    className="pl-link"
                    disabled={busy || loading}
                    onClick={() => {
                      type(filter)
                      void update(filter)
                    }}
                  >
                    <RefreshCw size={15} />
                    更新報導
                  </button>
                </div>
              </>
            )}
          </details>
        </div>
        {(loading || failed) && (
          <div role="status" className="rp-fetch">
            {loading ? (
              articles.length ? (
                '正在更新報導…'
              ) : (
                '正在讀取報導…'
              )
            ) : (
              <>
                <span>{articles.length ? '暫時無法更新，仍顯示上次的報導。' : '暫時無法取得報導。'}</span>
                <button className="pl-link" disabled={busy} onClick={() => void liveReports(row).reload()}>
                  <RefreshCw size={15} aria-hidden /> 重試
                </button>
              </>
            )}
          </div>
        )}
        <div className="pl-stories">
          {articles.map((article, i) => (
            <Story
              id={id}
              query={custom ? filter : undefined}
              key={JSON.stringify([article.url, data?.fetchedAt, filter, search?.kind])}
              article={article}
              lead={!custom && i === 0}
              period={period}
            />
          ))}
        </div>
        {!articles.length && !pending && <p className="rp-empty">{emptyMessage()}</p>}
        {!!articles.length &&
          skip &&
          !articles.some(
            (a) => a.summary || a.related?.length || (a.excerpt && a.excerpt.expiresAt > Date.now()),
          ) && (
            <button className="pl-btn rp-unsure" onClick={skip}>
              不熟略過
            </button>
          )}
        {!articles.length && local && (
          <button
            className="pl-btn rp-unsure"
            disabled={busy}
            onClick={() => {
              type(filter)
              void update(filter, true)
            }}
          >
            <Search size={17} /> 連線搜尋
          </button>
        )}
        {!articles.length && !custom && skip && (
          <button className="pl-btn pl-skip-reference" onClick={skip}>
            略過這家
          </button>
        )}
        <div className="rp-credit">
          資料來源{' '}
          <a {...external} href="https://tag.observe.tw/">
            新文易數 tag.observe.tw
          </a>
          {data && !local && <span> · 取得於 {stamp(data.fetchedAt)}</span>}
        </div>
        <details className="pl-detail rp-scope" onToggle={reveal}>
          <summary>參考範圍與比對方式</summary>
          <p className="pl-feed-note">{item.scope}</p>
          <p>
            預設依序查「立院」「立委」「政治」，沒有符合的報導才不限主題。從首組可用結果中優先看議政標題，排除重複、相近報導，最多列三篇。日期是查詢範圍。
          </p>
          <p>
            圖片與摘要取自原站。{!production && '摘句出自新文易數收錄的原文。'}
            同議題報導至少有兩個共同標籤，且標題有具體共用詞，可能是不同事件。色底標示標題共用詞，搜尋時改標搜尋詞。
          </p>
        </details>
        <a className="pl-link" href={'https://tag.observe.tw/media/' + id + '/'} {...external}>
          到新文易數看更多 <ArrowUpRight size={15} />
        </a>
        {!inline && channels.length > 0 && (
          <details className="pl-detail pl-video" onToggle={reveal}>
            <summary>YouTube · {channels.length} 個頻道</summary>
            {channelLinks}
          </details>
        )}
      </div>
      {!inline && (
        <div className="pl-foot rp-action">
          <div className="rp-action-head">
            {(tier || answer) && (
              <strong>
                <Logo media={item} size={22} />
                {item.name}
                {tier ? '排哪級？' : '偏哪邊？'}
              </strong>
            )}
            <button className="pl-link rp-back" onClick={close}>
              <ArrowLeft size={16} />
              {returnLabel}
            </button>
          </div>
          {tier && (
            <div role="group" aria-label={item.name + '的整體評價'} className="rp-answer rp-levels">
              {tierLabels.map((word, i) => (
                <button
                  key={word}
                  style={{ background: tierColors[i], color: '#17191c' }}
                  aria-pressed={tier.level === i}
                  onClick={() => tier.assign(i)}
                >
                  {word}
                </button>
              ))}
            </div>
          )}
          {answer && (
            <div role="group" aria-label={item.name + '的整體立場印象'} className="rp-answer">
              {labels.map((word, i) => (
                <button key={word} aria-pressed={current === i} onClick={() => answer(i as Point)}>
                  {word}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}
