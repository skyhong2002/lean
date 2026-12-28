import { describe, expect, it, vi } from 'vitest'
import { prepare, parseRound, type Selection } from '../server/aiRound'
import { generateDrafts } from '../server/generate-play'
import { eligibleBatch } from '../server/load-play'
import type { Bundle } from '../src/play/feeds'
const day = 86400000,
  end = day * 7,
  now = end + 1
const license = { reference: 'internal only', approved: true, startsAt: 0, expiresAt: end + 500 }
const sources = ['tag:pts', 'tag:cna']
const selection: Selection = {
  topic: '標題選材',
  target: '活動安排',
  start: 0,
  end,
  sources,
  exclusions: '去重',
  items: sources.map((source, i) => ({
    id: 'internal-id' + i,
    source,
    version: 1,
    publishedAt: day,
    checkedAt: end,
    period: { start: 0, end },
    candidates: sources,
    status: 'active',
    excerpt: i ? '未談活動。' : '有人質疑日期。',
    context: '私人上下文',
    url: 'https://example.com/' + i,
    license,
    machine: { ...license },
    rationale: 'r',
    duplicates: 'd',
    gaps: 'g',
    corrections: 'c',
  })),
}
const bundle: Bundle = {
  month: '202611',
  ranked: ['pts', 'cna'],
  channels: {},
  fetchedAt: '',
  rows: selection.items.map((m) => ({
    name: '',
    id: m.source.slice(4),
    icon: '',
    reference: {
      articles: [
        { title: '', url: m.url, datePending: false, publishedAt: new Date(m.publishedAt).toISOString() },
      ],
      fetchedAt: '',
    },
    politics: null,
  })),
}
const output = {
  quiz: {
    prompt: '提到哪件事？',
    options: ['日期', '時間', '地點'],
    sourceId: 's1',
    quote: '質疑日期',
    correct: 0,
    explanation: '筆記提到日期。',
  },
  attitude: { prompt: '這是什麼語氣？', options: ['平淡', '激動', '沉重'], sourceId: 's1', quote: '有人質疑' },
  readings: [
    { sourceId: 's1', tone: '偏質疑', status: 'proposed', finding: '引述質疑', quote: '有人質疑' },
    { sourceId: 's2', tone: '無法判斷', status: 'unknown', reason: '未說明' },
  ],
}
const batch = prepare(selection, now)
const draft = { model: 'resolved', output, generatedAt: now, version: batch.scope.version }
describe('local AI editorial workflow', () => {
  it('sends only anonymized IDs and scoped notes, preserving unknowns and separating unscored responses', () => {
    expect(JSON.parse(batch.input)).toEqual({
      topic: selection.topic,
      target: selection.target,
      start: 0,
      end,
      materials: [
        { sourceId: 's1', excerpt: '有人質疑日期。' },
        { sourceId: 's2', excerpt: '未談活動。' },
      ],
    })
    const round = parseRound(batch, draft, now)
    expect(round.questions[1]).not.toHaveProperty('correct')
    expect(round.sources[1].reading.status).toBe('unknown')
    expect(round.sources[0].medium).toBe('pts')
  })
  it('rejects a change of scope, extra grading, forged evidence, missing items and unsupported stances', () => {
    expect(() => parseRound(batch, { ...draft, version: 'other' }, now)).toThrow()
    for (const bad of [
      { ...output, attitude: { ...output.attitude, score: 1 } },
      { ...output, quiz: { ...output.quiz, quote: '不存在' } },
      { ...output, quiz: { ...output.quiz, correct: 3 } },
      { ...output, readings: [output.readings[0], output.readings[0]] },
      { ...output, readings: [output.readings[0], { ...output.readings[1], tone: '偏支持' }] },
      { ...output, readings: [output.readings[0]] },
    ])
      expect(() => parseRound(batch, { ...draft, output: bad }, now)).toThrow()
  })
  it('checks both approvals and the original ranked snapshot before any call', async () => {
    const ask = vi.fn(async () => draft)
    const denied = structuredClone(selection)
    denied.items[0].machine.approved = false
    await expect(
      generateDrafts(
        () => ({ bundle, selections: [denied] }),
        ask,
        () => now,
      ),
    ).rejects.toThrow()
    const changed = structuredClone(bundle)
    changed.rows[0].reference!.articles[0].datePending = true
    await expect(
      generateDrafts(
        () => ({ bundle: changed, selections: [selection] }),
        ask,
        () => now,
      ),
    ).rejects.toThrow()
    expect(ask).not.toHaveBeenCalled()
    expect(() => eligibleBatch({ ...bundle, ranked: [] }, selection, now)).toThrow()
  })
  it('stops before a queued request if its permission expires', async () => {
    const second = structuredClone(selection)
    second.topic = '第二題'
    second.items[0].machine.expiresAt = now + 5
    let time = now
    const ask = vi.fn(async () => {
      time += 6
      return { model: 'resolved', output }
    })
    await expect(
      generateDrafts(
        () => ({ bundle, selections: [selection, second] }),
        ask,
        () => time,
      ),
    ).rejects.toThrow()
    expect(ask).toHaveBeenCalledOnce()
  })
  it('drops all drafts on withdrawal during generation', async () => {
    const change = structuredClone(selection)
    const ask = vi.fn(async () => {
      change.items[0].status = 'withdrawn'
      return { model: 'resolved', output }
    })
    await expect(
      generateDrafts(
        () => ({ bundle, selections: [change] }),
        ask,
        () => now,
      ),
    ).rejects.toThrow()
    expect(ask).toHaveBeenCalledOnce()
  })
})
