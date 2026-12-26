// Synthetic briefs keep the usability study independent of the main ballot.
export const briefs = [
  { name: '試刊 A', text: '並列增建自行車道的交通效益與沿街店家對卸貨空間的疑慮。' },
  { name: '試刊 B', text: '以五則採訪呈現家長支持學校延後上課的理由。' },
  { name: '試刊 C', text: '整理居民反對興建高架道路的連署理由與替代方案。' },
  { name: '試刊 D', text: '只刊登市議會通過公園改建案的日期與表決數。' },
  { name: '試刊 E', text: '並列擴大行人區對通學的好處與居民對交通改道的擔憂。' },
  { name: '試刊 F', text: '整理學生支持延長圖書館開放時間的訪談。' },
  { name: '試刊 G', text: '報導商家反對取消公車專用道的原因與建議。' },
  { name: '試刊 H', text: '只列出廣場改建案的預算數字和投票結果。' },
]

export const terms = [
  {
    scene: '一篇報導分別訪問支持和反對新建公園的居民，雙方都說明了理由。',
    contrast: '雙方都有發言，不表示版面、脈絡與論據都一樣完整。',
  },
  {
    scene: '報導逐項列出議案名稱、預算與表決日期，你找不到作者對方案的評論。',
    contrast: '沒看出作者傾向，和讀到多種觀點是兩種不同的經驗。',
  },
  {
    scene: '你很認同報導提出的公共運輸方案。全文只採訪了支持這個方案的人。',
    contrast: '個人認同某個提案，也可能看出報導只呈現一方的理由。',
  },
  {
    scene: '你只看過一則轉貼的標題，還沒讀過這家媒體的其他報導。',
    contrast: '接觸不足時，無法判斷這家媒體是否長期呈現特定觀點。',
  },
  {
    scene: '同一家媒體在兩個議題中分別稱許不同政黨的提案，也都批評了執行方式。',
    contrast: '對個別提案的評價，可以和長期政治傾向不同。',
  },
]

export const tags = ['支持方', '反對方', '難判斷', '略過']
export const levels = ['會推薦', '視情況', '不推薦', '接觸不足', '略過']
export const modeNames = {
  single: '單選分類',
  multi: '複選分類',
  item: '逐項推薦',
  tier: '分層推薦',
  both: '分類與分層並用',
}
export type Mode = keyof typeof modeNames
export type Round = { mode: Mode; list: typeof briefs }

// Order and list are crossed independently so each control sees both
// lists in first and second position across a block of four participants.
export function rotation(group: number): Round[] {
  const first = group % 2 === 0
  const listA = briefs.slice(0, 4)
  const listB = briefs.slice(4)
  const [a, b] = group < 2 ? [listA, listB] : [listB, listA]
  return [
    { mode: first ? 'single' : 'multi', list: a },
    { mode: first ? 'multi' : 'single', list: b },
    { mode: first ? 'tier' : 'item', list: b },
    { mode: first ? 'item' : 'tier', list: a },
    { mode: 'both', list: first ? listA : listB },
  ]
}

export type Mark = { tags: string[]; level: string }
export type Sheet = { marks: Mark[]; revisions: number }

export function emptySheet(count: number): Sheet {
  return { marks: Array.from({ length: count }, () => ({ tags: [], level: '' })), revisions: 0 }
}

export function setMark(sheet: Sheet, index: number, field: keyof Mark, value: string, mode: Mode): Sheet {
  const mark = sheet.marks[index]
  const old = mark[field]
  const next = { ...mark }
  if (field === 'level') {
    if (next.level === value) return sheet
    next.level = value
  } else {
    const plural = mode === 'multi' || mode === 'both'
    const selected = next.tags.includes(value)
    if (!plural && selected) return sheet
    if (selected) next.tags = next.tags.filter(tag => tag !== value)
    else if (plural && tags.slice(0, 2).includes(value)) {
      next.tags = [...next.tags.filter(tag => tags.slice(0, 2).includes(tag)), value]
    } else next.tags = [value]
  }

  const marks = sheet.marks.slice()
  marks[index] = next
  return { marks, revisions: sheet.revisions + Number(old.length > 0) }
}

export function roundProgress(sheet: Sheet, mode: Mode) {
  const needTags = mode !== 'item' && mode !== 'tier'
  const needLevels = mode !== 'single' && mode !== 'multi'
  const complete = sheet.marks.filter(mark =>
    (!needTags || mark.tags.length > 0) && (!needLevels || mark.level)).length
  const skips = sheet.marks.filter(mark => mark.tags.includes('略過') || mark.level === '略過').length
  return { complete, skips, total: sheet.marks.length }
}
