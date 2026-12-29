import { expect, it } from 'vitest'
import { readCard, scaleText, replyHint } from '../src/play/friendCard'

it('invites friends only to the same public player and never forwards local paths', () => {
  const origin = 'https://lean.comeout.tw'
  for (const url of [
    'file:///home/me/private/play/index.html',
    'https://staging.invalid/',
    origin + '/user/secret',
  ]) {
    expect(replyHint(new URL(url), false)).toBe('用同一版 Lean 試玩檔，貼到「和朋友比」')
  }
  expect(replyHint(new URL(origin + '/?private=1'), false)).toBe('貼到「和朋友比」 https://lean.comeout.tw/#play')
  expect(replyHint(new URL(origin + '/'), true)).toBe('貼到「和朋友比」 https://lean.comeout.tw/#tier')
  const publicPage = new URL(origin + '/play/?key=private#ai')
  expect(replyHint(publicPage, true)).toBe('貼到「和朋友比」 https://lean.comeout.tw/play/#tier')
  expect(replyHint(publicPage, false)).toBe('貼到「和朋友比」 https://lean.comeout.tw/play/')
})

it('preserves every same-period answer in a forwarded scale card and rejects partial or merged texts', () => {
  const rows = [
    { id: 'a', name: '甲', point: 2 as const },
    { id: 'b', name: '乙', point: 3 as const },
  ]
  const card = scaleText(rows, '本期')
  const parse = (text: string) => readCard(text, '本期', rows).rows ?? null
  expect(parse(card.replace('多方並陳', '多元觀點'))).toEqual(rows)
  expect(card).toContain('甲　多方並陳')
  expect(parse(card.replace('多方並陳', '多元'))).toEqual(rows)
  expect(parse(card.replace('多方並陳', '立場多元') + '\n你覺得呢？')).toEqual(rows)
  expect(parse('欸你看我排的\n' + card + '\n你也玩從夯到拉了嗎？')).toEqual(rows)
  expect(parse(card.replace(' · 2 家', ''))).toEqual(rows)
  expect(parse('「' + card.replace(' · 2 家', '') + '」')).toEqual(rows)
  expect(parse(card.replace('甲　多方並陳\n', ''))).toBeNull()
  expect(parse(card.replace('乙　稍偏綠', '甲　多元'))).toBeNull()
  expect(parse(card.replace('本期', '上期'))).toBeNull()
  expect(parse(card.replace('多方並陳', '多元　偏綠'))).toBeNull()
  expect(parse(card + '\n' + card)).toBeNull()
  expect(parse(card.replaceAll('　', ' ').replace(/^/gm, '> '))).toEqual(rows)
  expect(parse(card.split('\n').slice(0, -2).join('\n'))).toEqual(rows)
  expect(parse(card.split('\n').slice(0, -3).join('\n'))).toBeNull()
  expect(parse(card + '\n乙 稍偏綠')).toBeNull()
})

it('keeps an omitted period explicit across chat forwards and same-page resume', () => {
  const rows = [
    { id: 'line', name: 'LINE TODAY', point: 2 as const },
    { id: 'e', name: 'ETtoday 新聞雲', point: 1 as const },
  ]
  const period = '2026/12/02 – 2026/12/29'
  const parse = (text: string) => readCard(text, period, rows)
  const undated = 'Lean · 我眼中的媒體 · 五段量尺 · 2 家\nLINE TODAY　多方並陳\nETtoday 新聞雲　稍偏藍'
  const expected = { tier: false, rows, otherPeriod: '未附日期' }
  expect(parse(undated)).toEqual(expected)
  const chat = ('我選好了\n' + undated + '\n你覺得呢？').replace(/^/gm, '14:32 小明：')
  const parsed = parse(chat)
  expect(parsed).toEqual(expected)
  expect(parse(scaleText(parsed.rows!, parsed.otherPeriod ?? period))).toEqual(expected)
  expect(parse('「Lean · 我眼中的媒體 · 五段量尺 · 1 家\nLINE TODAY　多元」\n換你了')).toEqual({
    ...expected,
    rows: rows.slice(0, 1),
  })
})

it('only infers an omitted date from the first complete answer in a counted stance card', () => {
  const rows = [
    { id: 'a', name: '甲', point: 2 as const },
    { id: 'b', name: '乙', point: 3 as const },
  ]
  const period = '2026/12/02 – 2026/12/29'
  const parse = (text: string) => readCard(text, period, rows)
  const card = scaleText(rows, period).replace(period + '\n', '')
  const chat = card.replace(/^/gm, '21:34 小芳：')
  expect(parse(card + '\n剛好都選完了')).toEqual({ tier: false, rows, otherPeriod: '未附日期' })
  for (const invalid of [
    card.replace(' · 2 家', ''),
    card.replace(' · 2 家', ' · 1 家'),
    card.replace(' · 2 家', ' · 3 家'),
    scaleText(rows, '未附日期').replace(' · 2 家', ''),
    card.replace('五段量尺', '量尺'),
    card.replace('乙　稍偏綠\n', ''),
    card.replace('甲　多方並陳', '甲　NPC'),
    card.replace('乙　稍偏綠', '乙　夯'),
    card.replace('甲　多方並陳', '甲　稍偏綠　多方並陳'),
    card.replace('甲　多方並陳', '丙　多方並陳'),
    card.replace('乙　稍偏綠', '甲　稍偏綠'),
    chat.replace('小芳：乙', '小明：乙'),
    chat + '\n21:35 小芳：乙　稍偏綠',
    '乙　NPC\n' + card,
    card + '\n' + card,
  ])
    expect(parse(invalid).rows).toBeUndefined()
  for (const invalid of ['昨天', '日期不明', '2026/12/01 – 2026/12/29', '2026/12/02 – 2026/12/32']) {
    expect(parse(scaleText(rows, invalid)).error).toContain('日期')
  }
})

it('recognises tier cards without treating spaces inside a name as column breaks', () => {
  const outlets = [{ id: 'line', name: 'LINE TODAY' }]
  const card = '> Lean · 從夯到拉 · 1 家\n> LINE TODAY  夯'
  expect(readCard(card, '本期', outlets)).toEqual({ tier: true, rows: [{ ...outlets[0], point: 0 }] })
  expect(readCard(card + '\nLINE TODAY  NPC', '本期', outlets).rows).toBeUndefined()
})

it('accepts an emoji after the last answer and distinguishes a different period from missing lines', () => {
  const rows = [{ id: 'line', name: 'LINE TODAY', point: 2 as const }]
  const text = scaleText(rows, '2026/12/01 – 2026/12/28')
  const today = '2026/12/02 – 2026/12/29'
  expect(readCard('14:32 小明：' + text, today, rows)).toEqual({
    tier: false,
    rows,
    otherPeriod: '2026/12/01 – 2026/12/28',
  })
  expect(readCard(text.replace('12/28', '12/32'), today, rows).rows).toBeUndefined()
  const tier = '小明：Lean · 從夯到拉 · 1 家\nLINE TODAY　NPC'
  expect(readCard(tier, today, rows).tier).toBe(true)
  for (const quote of ['＞', '｜', '> ']) {
    expect(readCard(tier.replace(/^/gm, quote), today, rows).tier).toBe(true)
  }
  expect(readCard('小明：「' + tier.slice(3) + '」', today, rows).tier).toBe(true)
  for (const combo of [text + '\n' + tier, tier + '\n' + text])
    expect(readCard(combo, today, rows).error).toContain('多張')
  expect(readCard('Lean · 從夯到拉 · 1 家\nLINE TODAY　NPC😆', '本期', rows).rows?.[0].point).toBe(3)
})

it('keeps grade rows intact in quoted chat messages and flags flattened cards', () => {
  const media = [
    { id: 'line', name: 'LINE TODAY' },
    { id: 'b', name: '乙' },
  ]
  const card = 'Lean · 從夯到拉 · 2 家\nLINE TODAY　夯\n乙　NPC'
  const parse = (text: string) => readCard(text, '本期', media)
  expect(parse('「' + card + '」\n你覺得呢？')).toEqual(parse(card))
  expect(parse('「' + card.replace('2 家', '1 家') + '」').rows).toBeUndefined()
  expect(parse(card.replace(/^/gm, '[19:15] 小明: ')).rows).toHaveLength(2)
  expect(parse(card.replaceAll('\n', ' ')).error).toContain('換行')
  expect(parse(card.replace(/^/gm, '[19:15] 小明: ').replace('小明: 乙', '小華: 乙')).rows).toBeUndefined()
  expect(parse(card + '\n[19:18] 小明: 乙 頂級').rows).toBeUndefined()
})

it('reads one author across timestamped lines and keeps quoted answers inside the card', () => {
  const rows = [
    { id: 'line', name: 'LINE TODAY', point: 0 as const },
    { id: 'b', name: '乙', point: 3 as const },
  ]
  const card = 'Lean · 從夯到拉 · 2 家\nLINE TODAY　夯\n乙　NPC'
  const parse = (text: string) => readCard(text, '本期', rows)
  const forwarded = ('『' + card + '』').replace(/^/gm, '21:34 小芳：> ')
  expect(parse('給你看\n' + forwarded + '\n你覺得呢？')).toEqual({ tier: true, rows })
  expect(parse(card.replace('\n', '\n21:34\n上午 8:15 小芳\n'))).toEqual({ tier: true, rows })
  expect(parse(forwarded.replace('21:34 小芳：> 乙', '[21:35] 小明: 乙')).error).toContain('只複製')
  expect(parse(forwarded.replace('2 家', '1 家')).rows).toBeUndefined()
  expect(parse(forwarded + '\n21:35 小芳：乙 頂級').error).toContain('原始訊息')
  expect(parse('『' + card.replace('夯\n乙', '夯』\n乙')).error).toContain('原始訊息')
  expect(parse(forwarded + '\n' + card).error).toContain('多張')
})

it('allows at most two chat timestamps before the answers and still validates the full period', () => {
  const rows = [
    { id: 'e', name: 'ETtoday 新聞雲', point: 1 as const },
    { id: 'line', name: 'LINE TODAY', point: 2 as const },
  ]
  const period = '2026/12/02 – 2026/12/29'
  const yesterday = '2026/12/01 – 2026/12/28'
  const parse = (text: string) => readCard(text, period, rows)
  const card = scaleText(rows, period)
  const chat = [
    '08:14 小明',
    '回覆 王大明',
    '「昨天的新聞？」',
    '> ' + card.replace(period, '> ' + period + '\n\n上午 8:15 小明\n'),
    '08:16 小明 哈哈你看看',
  ].join('\n')
  expect(parse(chat)).toEqual({ tier: false, rows })
  expect(parse(chat.replace(period, '')).error).toContain('日期')
  expect(parse(card.replace(period, '2026/12/01 – 2026/12/29')).error).toContain('日期')
  expect(parse(chat.replace(period, '08:14\n' + yesterday))).toEqual({
    tier: false,
    rows,
    otherPeriod: yesterday,
  })
  expect(parse(card.replace(/^/gm, '> 21:34 小芳：'))).toEqual({ tier: false, rows })
  for (const invalid of [
    chat.replace(period, ''),
    chat.replace(period, '2026/12/01 – 2026/12/29'),
    chat.replace(period, '08:13\n08:14\n' + period),
    chat.replace('上午 8:15', '上午 8:78'),
    chat.replace('上午 8:15', '08:14 小芳\n上午 8:15'),
    chat.replace('上午 8:15 小明', '上午 8:15 小明 看看'),
    chat.replace('LINE TODAY', '08:16\nLINE TODAY'),
    chat.replace('ETtoday 新聞雲　稍偏藍\n', ''),
  ])
    expect(parse(invalid).rows).toBeUndefined()
})

it('accepts the same sender separated from every line by a space or tab, including names with spaces', () => {
  const rows = [{ id: 'line', name: 'LINE TODAY', point: 0 as const }]
  const period = '2026/12/02 – 2026/12/29'
  const parse = (text: string) => readCard(text, period, rows)
  for (const card of [scaleText(rows, period), 'Lean · 從夯到拉 · 1 家\nLINE TODAY　夯']) {
    for (const prefix of ['18:52 小明 ', '18:52\t小明\t', '[18:52] June Lin ']) {
      const chat = card.replace(/^/gm, prefix)
      expect(parse(chat)).toEqual(parse(card))
      expect(parse(chat.replace(prefix + 'LINE TODAY', '18:52 小華 LINE TODAY')).rows).toBeUndefined()
      expect(parse(chat + '\n' + prefix + 'LINE TODAY　夯').rows).toBeUndefined()
    }
  }
})

it('allows chat time after the closing quote or last answer, preserving checks for extra rows', () => {
  const media = [{ id: 'b', name: '乙', point: 0 as const }]
  const period = '2026/12/02 – 2026/12/29'
  const parse = (value: string) => readCard(value, period, media)
  for (const card of [scaleText(media, period), 'Lean · 從夯到拉 · 1 家\n乙　夯']) {
    for (const time of ['10:15', ' 上午10:15', ' 已讀 下午8:30', '— 2026/12/29 10:15']) {
      expect(parse('「' + card + '」' + time)).toEqual(parse(card))
      expect(parse('“' + card + '”' + time)).toEqual(parse(card))
    }
    expect(parse(card + ' 10:15')).toEqual(parse(card))
    expect(parse('「' + card + '」10:15\n' + card).rows).toBeUndefined()
    expect(parse(card + '\n乙　夯 10:15').rows).toBeUndefined()
  }
})

it('strips only valid chat clocks attached to an answer, without hiding extra votes', () => {
  const media = [{ id: 'b', name: '乙', point: 4 as const }]
  const parse = (value: string) => readCard(value, '本期', media)
  const stance = scaleText(media, '本期').split('\n').slice(0, 3).join('\n')
  for (const card of [stance, 'Lean · 從夯到拉 · 1 家\n乙　拉完了']) {
    for (const time of [
      ' 10:25 PM',
      'am 10:25',
      '12:00pm',
      ' [22:15]',
      '22:15',
      '[9:31 AM]',
      '下午10:25',
      '10:32 p.m.',
      '[已讀]',
      '【10:32 PM】',
      '已讀',
    ]) {
      expect(parse(card + time)).toEqual(parse(card))
      expect(parse(card + '\n乙　NPC' + time).rows).toBeUndefined()
      expect(parse(card + time + '\n' + card).rows).toBeUndefined()
    }
    for (const bad of [
      '13:00 PM',
      '00:10am',
      '[23:60]',
      '12:00]',
      '錯誤22:15',
      '下午13:36',
      '【10:32 PM]',
      '已讀但不同意',
      '25:15 p.m.',
    ]) {
      expect(parse(card + bad).rows).toBeUndefined()
    }
  }
})
