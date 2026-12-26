export type Media = {
  version?: string | null
  id: string
  name: string
  aliases: readonly string[]
  scope: string
  url: string
}

export const QUESTION = '就你接觸到的台灣政治新聞，這家媒體整體較常呈現哪些觀點？'

export const OPTIONS = [
  { id: 'blue', label: '偏藍', description: '較常呈現泛藍陣營的觀點' },
  { id: 'green', label: '偏綠', description: '較常呈現泛綠陣營的觀點' },
  { id: 'white', label: '偏白', description: '較常呈現民眾黨的觀點' },
  { id: 'red', label: '偏紅', description: '較常呈現中國共產黨的觀點' },
  { id: 'varies', label: '依議題而異', description: '不同議題呈現的觀點有差異' },
  { id: 'unclear', label: '看不出明顯傾向', description: '有接觸，沒看到固定的方向' },
  { id: 'unsure', label: '有接觸但難判斷', description: '看過報導，仍不確定怎麼歸類' },
  { id: 'unfamiliar', label: '接觸不足', description: '這段時間很少看這家的政治新聞' },
  { id: 'skip', label: '略過', description: '這一題先不回答' },
] as const

export type Choice = typeof OPTIONS[number]['id']
export type Answers = Partial<Record<string, readonly Choice[]>>
const directions = new Set<Choice>(['blue', 'green', 'white', 'red'])

export function toggleChoice(previous: readonly Choice[] = [], choice: Choice): Choice[] {
  if (previous.includes(choice)) return previous.filter(value => value !== choice)
  if (!directions.has(choice)) return [choice]
  return OPTIONS.map(o => o.id).filter(id => directions.has(id) && (previous.includes(id) || id === choice))
}

export function setAnswer(answers: Answers, id: string, next: readonly Choice[]): Answers {
  const updated = { ...answers }
  if (next.length) updated[id] = next
  else delete updated[id]
  return updated
}

export function answerLabels(choices: readonly Choice[] = []) {
  return OPTIONS.filter(o => o.id !== 'skip' && choices.includes(o.id)).map(o => o.label)
}

export function summary(media: readonly Media[], answers: Answers) {
  const pending = media.filter(m => !answers[m.id]?.length)
  const skipped = media.filter(m => answers[m.id]?.includes('skip'))
  const answered = media.filter(m => answers[m.id]?.length && !answers[m.id]?.includes('skip'))
  const groups = OPTIONS.filter(o => o.id !== 'skip').map(option => ({
    ...option, items: answered.filter(m => answers[m.id]?.includes(option.id)),
  })).filter(o => o.items.length > 0)
  return { pending, skipped, answered, groups }
}

// Anchor the recall window to the date in Taiwan, independent of device time zone.
export function observationPeriod(now = new Date()) {
  const end = new Date(now.getTime() + 8 * 3600_000)
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 27)
  const format = (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '/')
  return format(start) + ' – ' + format(end)
}
