import { describe, expect, it, vi } from 'vitest'
import {
  analyze,
  checkedBody,
  fullRounds,
  hash,
  indexedBody,
  resolvePlan,
  runId,
  type Plan,
} from '../server/fullText'
import type { Bundle } from '../src/play/feeds'
const now = Date.now()
const day = 86400000
const end = now - 1000,
  start = end - 7 * day,
  publishedAt = end - day,
  expiresAt = publishedAt + day * 7
const sources = ['tag:pts', 'tag:cna']
const license = { startsAt: publishedAt, expiresAt, approved: true, reference: 'local' }
const plan: Plan = {
  start,
  end,
  sources,
  exclusions: '去重',
  topic: '測試議題',
  target: '施行日期',
  items: sources.map((source, i) => ({
    source,
    id: 'article' + i,
    version: 1,
    tagId: i + 1,
    url: 'https://example.org/' + i,
    publishedAt,
    checkedAt: end,
    license,
    machine: { ...license },
    period: { start, end },
    candidates: sources,
    status: 'active',
    context: 'c',
    rationale: 'r',
    duplicates: 'd',
    gaps: 'g',
    corrections: 'c',
  })),
}
const titles = ['首篇報導討論日期', '第二篇報導討論時程']
const bundle: Bundle = {
  month: '',
  ranked: ['pts', 'cna'],
  channels: {},
  fetchedAt: '',
  rows: plan.items.map((item, i) => ({
    id: item.source.slice(4),
    name: '',
    icon: '',
    politics: null,
    reference: {
      fetchedAt: '',
      articles: [
        { url: item.url, title: titles[i], datePending: false, publishedAt: new Date(publishedAt).toISOString() },
      ],
    },
  })),
}
const items = resolvePlan(bundle, plan, now).selection.items
function api(i: number) {
  const item = items[i]
  const body = '內文獨有的討論細節第' + i + '篇。' + '一段共同背景。'.repeat(35) + '這裡是最後一段落的證據。'
  return {
    article: {
      id: item.tagId,
      media: item.source.slice(4),
      title: item.excerpt,
      url: item.url,
      publishedAt: new Date(publishedAt).toISOString(),
    },
    content: { body, status: 'ok', chars: body.length, expiresAt: new Date(expiresAt).toISOString() },
  }
}
const read = async (item: (typeof items)[number]) => checkedBody(item, api(item.tagId - 1), now)
const verify = () => {}
function reply(input: string) {
  const { materials } = JSON.parse(input)
  const body = !!materials[0].citations
  const readings = titles.map((title, i) => ({
    sourceId: 's' + (i + 1),
    tone: body ? '偏質疑' : '未見表態',
    status: 'proposed',
    finding: '受訪者的說法',
    quote: body ? 's' + (i + 1) + '-2' : title,
  }))
  const options = ['今天', '明天', '昨天']
  return {
    model: 'local',
    output: {
      readings,
      ...(body
        ? {
            quiz: { sourceId: 's1', quote: 's1-1', prompt: '何時？', options, correct: 0, explanation: '說明' },
            attitude: { sourceId: 's2', quote: 's2-1', prompt: '你的觀察？', options },
          }
        : {}),
    },
  }
}
const ask = async (_prompt: string, input: string) => reply(input)
describe('全文配對', () => {
  it('rejects missing, truncated, expired, mismatched and unavailable material', () => {
    const { article, content } = api(0)
    for (const row of [
      null,
      {},
      { article: { ...article, media: 'cna' }, content },
      { article: { ...article, title: '別篇' }, content },
      ...[{ status: 'missing' }, { body: content.body.slice(1) }, { expiresAt: new Date(now).toISOString() }].map(
        (extra) => ({ article, content: { ...content, ...extra } }),
      ),
    ])
      expect(() => checkedBody(items[0], row, now)).toThrow()
    expect(() => resolvePlan(bundle, plan, expiresAt)).toThrow()
  })
  it('blocks machine use before fetching', async () => {
    const denied = structuredClone(plan)
    denied.items[1].machine.approved = false
    const fetcher = vi.fn(read)
    await expect(analyze(denied, bundle, verify, ask, fetcher)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('pairs separate title and unabridged body calls without persisting bodies', async () => {
    const spy = vi.fn(ask)
    const round = await analyze(plan, bundle, verify, spy, read)
    expect(spy).toHaveBeenCalledTimes(2)
    const sent = spy.mock.calls.map((a) => JSON.parse(a[1]).materials)
    expect(sent[0][0].excerpt).toBe(titles[0])
    expect(sent[1][0].excerpt).toBe(api(0).content.body)
    expect(JSON.stringify(round)).not.toContain('一段共同背景')
    expect(round.sources[0]).toMatchObject({
      excerpt: titles[0],
      tone: '偏質疑',
      headlineTone: '未見表態',
      reading: { quote: '這裡是最後一段落的證據' },
    })
    const saved = { version: runId(bundle, [plan], now), rounds: [round], digest: hash([round]) }
    const pack = () => fullRounds(bundle, [plan], saved, Date.now())
    expect(pack()).toEqual([round])
    saved.digest = 'changed'
    expect(pack).toThrow()
    for (const extra of [{ articleId: 2 }, { body: 'private' }, { excerpt: '正文' }]) {
      saved.rounds = [structuredClone(round)]
      Object.assign(saved.rounds[0].sources[0], extra)
      saved.digest = hash(saved.rounds)
      expect(pack).toThrow()
    }
  })
  it('rejects swapped quotes, single-source quizzes and personal labels after one retry', async () => {
    for (const edit of ['wrong', 'single', 'inference']) {
      const spoof = vi.fn(async (_prompt: string, input: string) => {
        const response = reply(input)
        const { attitude, readings } = response.output
        if (attitude) {
          if (edit === 'wrong') attitude.quote = 's1-1'
          if (edit === 'single') Object.assign(attitude, { sourceId: 's1', quote: 's1-1' })
          if (edit === 'inference') readings[0].finding = '這家媒體整體偏綠，讀者也偏綠'
        }
        return response
      })
      await expect(analyze(plan, bundle, verify, spoof, read)).rejects.toThrow()
      expect(spoof).toHaveBeenCalledTimes(3)
    }
  })
  it('recovers from miscopied headline punctuation only with exact source IDs', async () => {
    let n = 0
    await analyze(
      plan,
      bundle,
      verify,
      async (_, input) => {
        const response = reply(input)
        if (n === 0) response.output.readings[0].quote = '錯誤'
        if (n === 1) for (const row of response.output.readings) row.quote = row.sourceId
        n++
        return response
      },
      read,
    )
    expect(n).toBe(3)
  })
  it('leaves long unpunctuated text intact and indexes unique contiguous spans', () => {
    const excerpt = Array.from({ length: 100 }, (_, i) => 'word' + i).join(' ')
    const indexed = indexedBody(JSON.stringify({ materials: [{ sourceId: 's1', excerpt }] }))
    const row = JSON.parse(indexed.input).materials[0]
    expect(row.excerpt).toBe(excerpt)
    expect(row.citations['s1-1']).toBe(excerpt.slice(0, 48).trim())
  })
})
