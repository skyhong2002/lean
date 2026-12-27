import { type Answers, type Media, OPTIONS, observationPeriod, answerLabels, toggleChoice } from '../model'
import { cardText } from '../card'

export type Outlet = Media & { count: number | null }

export function classify(a: Answers[string], b: Answers[string]) {
  if (!a?.length || !b?.length || [...a, ...b].some((v) => ['unsure', 'unfamiliar', 'skip'].includes(v)))
    return '不比較'
  if (a.length === b.length && a.every((v) => b.includes(v))) return '選項相同'
  return a.some((v) => b.includes(v)) ? '部分重疊' : '選項不同'
}

// Accept only the exact, human-readable card for this period and this roster.
// No encoded answers, storage, trackers or callback URL.
export function parseCard(text: string, media: readonly Media[], period: string): Answers | null {
  if (!text || text.length > 2000) return null
  const input = text.trim().replaceAll('\r\n', '\n')
  const lines = input.split('\n').slice(4, -2)
  if (!lines.length || lines.length > media.length) return null
  const answers: Answers = {}
  for (const line of lines) {
    const [name, labels] = line.split('　')
    const items = media.filter((m) => m.name === name)
    if (items.length !== 1 || !labels) return null
    const id = items[0].id
    if (answers[id]) return null
    for (const label of labels.split('、')) {
      const choice = OPTIONS.find((o) => o.label === label && o.id !== 'skip')
      if (!choice) return null
      answers[id] = toggleChoice(answers[id], choice.id)
    }
  }
  const rows = Object.entries(answers).map(([id, a]) => ({
    name: media.find((m) => m.id === id)!.name,
    labels: answerLabels(a),
  }))
  return input === cardText(rows, period) ? answers : null
}

// A chat app may wrap the message in sender names or forwarded text.
// Never navigate to a pasted address, and never combine two people's cards.
export function readMessage(text: string, media: readonly Media[], period: string, link: string) {
  const contents = text.replaceAll('\r\n', '\n').split('\n')
  const [heading, , question] = cardText([{ name: '', labels: [] }], period).split('\n')
  const start = contents.findIndex((line) => line.trim() === heading)
  if (start < 0 || text.split(heading).length !== 2 || contents[start + 2]?.trim() !== question)
    return { error: '請貼一張 Lean 文字卡，包含標題、日期、問題和答案。' }
  if (contents[start + 1]?.trim() !== period) return { error: '這張卡的日期不同，請用台灣時間今天的文字卡。' }
  const preceding = contents
    .slice(0, start)
    .reverse()
    .find((line) => line.trim())
  const roster = preceding?.includes('#/contribute/') ? preceding : undefined
  if (roster && roster.trim() !== link) return { error: '媒體名單不同。請先打開對方傳來的名單。' }
  const footer = cardText([{ name: '', labels: [] }], period)
    .split('\n')
    .at(-1)!
  const end = contents.findIndex((line, i) => i > start && line.trim() === footer)
  if (end < 0) return { error: '文字卡缺少結尾，請貼上完整訊息。' }
  const lines = contents.slice(start, end + 1).map((line) => line.trim())
  if (lines.some((line) => line.includes('　') && !media.some((m) => line.startsWith(m.name + '　'))))
    return { error: '有媒體不在這份名單中，請先打開對方的連結。' }
  const answers = parseCard(lines.join('\n'), media, period)
  return answers ? { answers } : { error: '讀不到答案。請保留原本的媒體名稱和選項，再貼一次。' }
}

// Recover only the two explicitly shared texts. Keep their original windows
// separate from today's drafts, receipts and live statistics.
export function recoverCard(text: string, media: readonly Media[], link: string, today: string) {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  const heading = cardText([{ name: '', labels: [] }], today).split('\n')[0]
  const index = lines.findIndex((line) => line.trim() === heading)
  const period = lines[index + 1]?.trim() || ''
  const end = period.split(' – ')[1]
  const date = new Date(end?.replaceAll('/', '-') + 'T00:00:00Z')
  if (index < 0 || !Number.isFinite(+date) || observationPeriod(date) !== period || period > today)
    return { error: '請貼上完整的 Lean 訊息，含正確的觀察日期。' }
  const result = readMessage(text, media, period, link)
  if (!result.answers) return { error: result.error }
  return { answers: result.answers, period }
}
