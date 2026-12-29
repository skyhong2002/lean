import { describe, expect, it, vi } from 'vitest'
import { attachCoverage, comparisonTerm } from '../server/attachCoverage.ts'
import { readableExcerpt, shortPassage } from '../server/reportExcerpt.ts'
import { commonHeadlineTerm, reportSummary, variedReports, within, type Bundle } from '../src/play/feeds.ts'

it('highlights a specific shared topic in every visible headline, even if a tag is missing', () => {
  const peers = [
    { title: '公聽會談國安基金', shared: ['公聽會', '立院'] },
    { title: '國安基金修法公聽會', shared: ['公聽會', '國安基金'] },
  ]
  expect(commonHeadlineTerm('國安基金公聽會', peers)).toBe('國安基金')
  expect(commonHeadlineTerm('立院公聽會', peers)).toBeUndefined()
  expect(
    commonHeadlineTerm('立法院公聽會提案', [
      { title: '立法院公聽會提案', shared: ['立法院', '公聽會', '提案'] },
    ]),
  ).toBeUndefined()
})

it('checks both tagged variants and their amount before highlighting a short topic', () => {
  const peers = [
    { title: '普發現金1萬入帳', shared: ['普發１萬', '財政部', '普發現金'] },
    { title: '普發1萬登記入帳', shared: ['登記入帳', '財政部', '普發1萬'] },
  ]
  expect(commonHeadlineTerm('普發1萬入帳日', peers)).toBe('普發')
  expect(commonHeadlineTerm('普發2萬入帳日　另有1萬', peers)).toBeUndefined()
  expect(commonHeadlineTerm('普發1萬入帳日', peers.slice(0, 1))).toBeUndefined()
})

const base = '2026-12-28T07:00:00Z'
const publishedAt = '2026-12-27T10:00:00Z'
const image = 'https://media.example/article.webp'
const url = 'https://media.example/article'
const thumbnail = 'data:image/webp;base64,UklGRg=='
const related = {
  media: 'udn',
  url: 'https://other.example/two',
  title: '國安基金護盤二',
  publishedAt,
  shared: ['國安基金', '議會'],
}
const article = {
  id: 12,
  url,
  title: '國安基金護盤一',
  publishedAt,
  datePending: false,
  image,
  related: [
    related,
    { ...related, media: 'setn' },
    { ...related, media: 'other' },
    { ...related, url: 'javascript:void(0)' },
  ],
}
function sampleBundle(): Bundle {
  return {
    month: '202611',
    ranked: ['setn'],
    channels: {},
    fetchedAt: base,
    rows: ['setn', 'udn'].map((id) => ({ id, name: id, icon: '', politics: null, reference: null })),
  }
}
function overlay(fetchedAt = base, photo = { image, url, thumbnail }, snapshot = base) {
  const data = sampleBundle()
  attachCoverage(
    data,
    {
      base: snapshot,
      rows: { setn: { 立院: { fetchedAt, articles: [article, { ...article, url: 'file:///local' }] } } },
    },
    { 12: photo },
  )
  return data.rows[0].legislature?.articles
}
describe('local report overlay', () => {
  it('only attaches matching thumbnails and known, distinct publishers with web links', () => {
    expect(overlay()).toEqual([{ ...article, thumbnail, related: [related] }])
  })
  it('preserves the default selection for a different snapshot or older lookup', () => {
    expect(overlay(base, undefined, publishedAt)).toBeUndefined()
    expect(overlay(publishedAt)).toBeUndefined()
  })
  it('never replaces a missing or changed photo with an external URL', () => {
    for (const patch of [{ image: url }, { url: image }, { thumbnail: image }]) {
      expect(overlay(base, { image, url, thumbnail, ...patch })?.[0].thumbnail).toBeUndefined()
    }
  })
  it('uses Taipei date boundaries for both reference and comparison articles', () => {
    const period = '2026/12/02 – 2026/12/29'
    expect(within('2026-12-01T15:59:59Z', period)).toBe(false)
    expect(within('2026-12-01T16:00:00Z', period)).toBe(true)
    expect(within('2026-12-29T15:59:59Z', period)).toBe(true)
    expect(within('2026-12-29T16:00:00Z', period)).toBe(false)
  })
  it('rechecks old hard cuts and expiry without changing the source snapshot', () => {
    const data = sampleBundle()
    const lead = '立法院院會三讀通過修正案，將這項停徵措施延長10年'
    const now = Date.now()
    const publishedAt = new Date(now - 60000).toISOString()
    const expiresAt = now + 60000
    const articles = [
      { text: lead + '，至2036年1…', expiresAt },
      { text: lead + '，金額新台幣1,234,56…', expiresAt },
      { text: 'The committee called for amendments to the Political Donati…', expiresAt },
      { text: lead + '，' + '文字'.repeat(50), expiresAt },
      { text: 'The committee opposed the U.S.', expiresAt },
      { text: 'The committee opposed the U.S. Senate proposal.', expiresAt },
      { text: lead, expiresAt: now },
      { text: lead, expiresAt: now + 604800000 },
    ].map((excerpt) => ({ ...article, publishedAt, excerpt }))
    const snapshot = structuredClone(articles)
    attachCoverage(data, { base, rows: { setn: { 立院: { fetchedAt: base, articles } } } }, {})
    const safe = { text: lead, expiresAt }
    const results = data.rows[0].legislature?.articles.map((a) => a.excerpt)
    expect(results).toEqual([
      safe,
      safe,
      undefined,
      safe,
      undefined,
      { text: 'The committee opposed the U.S. Senate proposal.', expiresAt },
      undefined,
      undefined,
    ])
    expect(articles).toEqual(snapshot)
  })
})

it('drops loose keyword matches and keeps distinct coverage in the opening selection', () => {
  expect(
    comparisonTerm('明年將提名總統參選人', { ...related, title: 'NCC明年人事案', shared: ['提名', '明年'] }),
  ).toBeUndefined()
  expect(
    comparisonTerm('Taiwan coast guard', {
      ...related,
      title: 'Taiwan wins medal',
      shared: ['Taiwan', 'Japan'],
    }),
  ).toBeUndefined()
  expect(
    comparisonTerm('立院普發提案', { ...related, title: '立院普發提案三讀', shared: ['提案', '立院'] }),
  ).toBeUndefined()
  expect(comparisonTerm('國安基金初審通過', related)).toBeUndefined()
  const titles = ['國安基金護盤', '立院初審國安基金擴增', '選舉日程公布', '教師法修法']
  expect(variedReports(titles.map((title) => ({ ...article, title }))).map((a) => a.title)).toEqual([
    titles[0],
    titles[2],
    titles[3],
  ])
})

it('only quotes a short contiguous passage from verified current full text', async () => {
  const { reportExcerpt } = await import('../server/reportExcerpt.ts')
  const publishedAt = new Date(Date.now() - 60000).toISOString()
  const item = { ...article, publishedAt, media: 'setn' }
  const lead = '立法院院會三讀通過修正草案，將部分債券停徵措施延長十年'
  const body = [
    '文章署名',
    '-'.repeat(39),
    '一段可核對的內文'.repeat(40),
    lead + '，' + '文字'.repeat(40),
  ].join('\n')
  const expiresAt = Date.now() + 60000
  const mock = vi.fn(async () =>
    Response.json({
      article: item,
      content: { body, chars: body.length, status: 'ok', expiresAt: new Date(expiresAt).toISOString() },
    }),
  )
  vi.stubGlobal('fetch', mock)
  try {
    expect(await reportExcerpt('setn', { ...item, summary: '已有摘要' })).toBeUndefined()
    expect(
      await reportExcerpt('setn', {
        ...item,
        publishedAt: new Date(Date.now() - 8 * 86400000).toISOString(),
      }),
    ).toBeUndefined()
    expect(mock).not.toHaveBeenCalled()
    expect(await reportExcerpt('setn', item)).toEqual({ text: lead, expiresAt })
    await expect(reportExcerpt('udn', item)).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('preserves the full subject after initialisms and titles in English reporting', () => {
  for (const line of [
    'The committee opposed the U.S. Senate proposal last Friday.',
    'A group of legislators invited Dr. Wang to the public hearing.',
    'The council heard testimony from U.N. Secretary General staff.',
  ]) {
    expect(shortPassage(line)).toBe(line)
    expect(shortPassage(line + ' More news follows.')).toBe(line)
    expect(reportSummary('Hearing', line.slice(0, -1))).toBeUndefined()
    expect(reportSummary('Hearing', line)).toBe(line)
  }
})

it('backs up to a clause instead of cutting through dates, amounts, or English words', () => {
  for (const cut of [
    '至2036年1',
    '至民國125年12月3',
    '金額1,234,56',
    '金額１，２３４，',
    '金額123.',
    'Political Donati',
  ]) {
    const lead = '文'.repeat(77 - cut.length)
    const line = lead + '，' + cut + '1234年後續內容。'
    expect(shortPassage(line)).toBe(lead)
    expect(shortPassage([...line].slice(0, 78).join('') + '…')).toBe(lead)
  }
  expect(shortPassage('word '.repeat(20))).toBeUndefined()
  const full = '𠮷'.repeat(77) + '。'
  expect(shortPassage(full + '下一句。')).toBe(full)
  expect(shortPassage('文'.repeat(78) + '。')).toBeUndefined()
})

it('avoids clause breaks inside quotes, parentheticals and conditions', () => {
  const lead = '立法院今天三讀通過考試法修正草案，考試制度將有重大變革'
  for (const tail of [
    '「內容，未完',
    '（細節，未完',
    '《書名，未完',
    '"The draft, unfinished',
    '經討論後，決議',
  ]) {
    expect(shortPassage(lead + '，' + tail + '…')).toBe(lead)
  }
  const first = '立法院今天三讀通過一項關於考試制度的修正草案'
  expect(shortPassage(first + '，大學生若有需求，未來將可申請…')).toBe(first)
  expect(shortPassage(first + '，未來各學系學生，若通過考試，可以申請…')).toBe(first)
  const english = 'The committee voted for the amendment.'
  expect(shortPassage(english + ' The next meeting is on January 1…')).toBe(english)
})

it('excludes broad political tags, commentary, and articles outside the compared brand', () => {
  expect(
    comparisonTerm('民進黨批國民黨刪教育預算', {
      ...related,
      title: '國民黨邀民進黨辯論核能政策',
      shared: ['民進黨', '國民黨'],
    }),
  ).toBeUndefined()
  expect(
    comparisonTerm('立法院行政院爭論核能政策', {
      ...related,
      title: '立法院行政院談選舉日程',
      shared: ['立法院', '行政院'],
    }),
  ).toBeUndefined()
  expect(
    comparisonTerm('明年12月30日審議', {
      ...related,
      title: '明年12月30日選舉',
      shared: ['12月30日', '明年'],
    }),
  ).toBeUndefined()
  expect(
    comparisonTerm('民進黨為2028選戰備戰', {
      ...related,
      title: '民進黨提2028台灣綠能目標',
      shared: ['民進黨', '2028'],
    }),
  ).toBeUndefined()
  for (const patch of [
    { media: 'yahoo', url: 'https://tw.finance.yahoo.com/news/story' },
    { media: 'ltn', title: '自由廣場》國安基金護盤' },
    { title: '【重磅快評】國安基金護盤' },
  ]) {
    expect(comparisonTerm(article.title, { ...related, ...patch })).toBeUndefined()
  }
  expect(
    comparisonTerm('鄭正鈐服務處被搜', {
      ...related,
      title: '檢調搜索服務處 鄭正鈐回應',
      shared: ['立委', '鄭正鈐'],
    }),
  ).toBe('鄭正鈐')
})

it('does not show broken or redundant descriptions and bounds multiline inputs', async () => {
  const { reportSummary } = await import('../src/play/feeds.ts')
  expect(reportSummary('新聞標題', '國民黨花蓮縣部：2028下屆區域立委將提')).toBeUndefined()
  const full = '一段\n' + '文字'.repeat(54) + '。'
  expect(reportSummary('新聞標題', full + '文字'.repeat(2500) + '。')).toBe(full)
  expect(reportSummary('新聞標題', full + '與會人員和財政部長莊翠...')).toBe(full)
  expect(reportSummary('新聞標題', '文字'.repeat(24) + '...')).toBeUndefined()
  expect(reportSummary('新聞標題', full + '歡迎訂閱頻道，點擊鈴鐺！')).toBe(full)
  expect(reportSummary('新聞標題', 'This is a full sentence about the event. The following is incompl')).toBe(
    'This is a full sentence about the event.',
  )
})

it('keeps a complete quote or falls back to an earlier sentence without filling in missing words', async () => {
  const { reportSummary } = await import('../src/play/feeds.ts')
  const lead = '這是一個可獨立閱讀的完整句子，後面才是受訪者的原話。'
  const open = '他談到未來的具體規畫時問：「做得到嗎？這件事還要'
  const quote = open + '多久才能完成？？」'
  expect(reportSummary('標題', lead + open)).toBe(lead)
  expect(reportSummary('標題', open)).toBeUndefined()
  expect(reportSummary('標題', lead + quote)).toBe(lead + quote)
  expect(shortPassage(quote + '其他報導內容')).toBe(quote)
  expect(shortPassage(open + '再'.repeat(80) + '說。」')).toBeUndefined()
  expect(readableExcerpt(open + '…')).toBe(false)
})
