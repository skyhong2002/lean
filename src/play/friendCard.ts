import { labels, type Point } from './scale'
import type { ScaleEntry } from './scalePoster'
import { tierLabels } from './tierPoster'
import { observationPeriod } from '../model'

const note = '個人觀察，非媒體立場定論，也不代表我的政治認同。'

const heading = 'Lean · 我眼中的媒體 · 五段量尺'
const reply = '換你了，哪一家跟我看法最不同？'
export const undatedPeriod = '未附日期'

export function scaleText(rows: ScaleEntry[], period: string) {
  return [
    heading + ' · ' + rows.length + ' 家',
    period,
    ...rows.map((row) => row.name + '　' + labels[row.point]),
    note,
    reply,
  ].join('\n')
}

export const tierHeading = 'Lean · 從夯到拉'

export function tierText(rows: readonly { name: string; point: number }[]) {
  return [
    tierHeading + ' · ' + rows.length + ' 家',
    ...rows.map((m) => m.name + '　' + tierLabels[m.point]),
  ].join('\n')
}

// Never forward a local file path, private host, query string or reader state.
// A public link is useful only when this same player is actually served there.
export function replyHint({ origin, pathname }: Pick<Location, 'origin' | 'pathname'>, tier: boolean) {
  if (origin === 'https://lean.comeout.tw' && ['/', '/play/', '/play/index.html'].includes(pathname))
    return '貼到「和朋友比」 ' + origin + pathname + (tier ? '#tier' : pathname === '/' ? '#play' : '')
  return '用同一版 Lean 試玩檔，貼到「和朋友比」'
}

type Outlet = { name: string; id: string }

const quotePrefix = /^(?:[>＞|｜] *)+/u
const minutes = /:[0-5]\d(?::[0-5]\d)?/.source
const twelve = '(?:0?[1-9]|1[0-2])' + minutes
const ampm = /(?:[AaPp][Mm]|[AaPp]\.[Mm]\.)/.source
const clock = `(?:(?:上午|下午|${ampm}) ?${twelve}|${twelve} ?${ampm}|(?:[01]?\\d|2[0-3])${minutes})`
const bracketed = `(?:\\[${clock}\\]|【${clock}】)`
const timestamp = `(?:${bracketed} *|${clock}(?: |$))`
// Some messengers append the time directly to the answer. Strip only a
// complete clock after a label, quote or space, never arbitrary trailing text.
const oldMiddle = new Set(['立場多元', '多元觀點', '多元'])
const afterAnswer = [...labels, ...tierLabels, ...oldMiddle].join('|')
const suffixTime = new RegExp(
  `(?<=[」』” ]|${afterAnswer}) *(?:\\[已讀\\]|已讀|(?:已讀 *)?(?:[—–-]? *\\d{4}/\\d{1,2}/\\d{1,2} +)?(?:${bracketed}|${clock}))$`,
  'u',
)
const senderPrefix = new RegExp(`^${timestamp}([^:：]{1,60})[:：] *`, 'u')
const timeLine = new RegExp(`^${timestamp}([\\p{L}\\p{N}_.-]{1,60})?$`, 'u')

// Match the last column so outlet names containing spaces stay intact.
function readAnswer(
  line: string,
  values: readonly string[],
  outlets: readonly Outlet[],
): ScaleEntry | undefined {
  const at = line.lastIndexOf(' ')
  const name = line.slice(0, at)
  const value = line.slice(at + 1)
  const point = values.indexOf(oldMiddle.has(value) ? labels[2] : value)
  if (at < 1 || point < 0) return
  const matches = outlets.filter((m) => m.name === name)
  if (matches.length !== 1) return
  return { id: matches[0].id, name, point: point as Point }
}

type Card =
  | { error: string; tier?: never; rows?: never; otherPeriod?: never }
  | { error?: never; tier: boolean; rows: ScaleEntry[]; otherPeriod?: string }
export function readCard(input: string, period: string, outlets: readonly Outlet[]): Card {
  const invalid = { error: '請朋友在「和朋友比」複製文字卡，再整段貼上。' }
  const ambiguous = { error: '請只複製文字卡的原始訊息，保留換行。' }
  if (input.length > 8000) return invalid
  const senders = new Set<string>()
  const lines = input
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/\s+/gu, ' ')
        .replace(quotePrefix, '')
        .replace(senderPrefix, (_, name: string) => {
          senders.add(name.trim())
          return ''
        })
        .replace(quotePrefix, '')
        .replace(suffixTime, '')
        .replace(/(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\p{Emoji_Modifier})+$/gu, '')
        .trimEnd(),
    )
    .filter(Boolean)
  // A messaging app can prepend the time and sender name on the first line.
  const start = lines.findIndex((line) => line.includes('Lean · '))
  if (start < 0) return invalid
  // Some chat exports use tabs or spaces, with no colon after the name.
  // Only strip a whole sender prefix witnessed on the heading. An outlet
  // can contain spaces of its own (for example LINE TODAY).
  const timed = new RegExp('^' + timestamp, 'u')
  const sender = lines[start].match(
    new RegExp('^' + timestamp + '([^:：]{1,60}) (?=[「『“]?Lean · )', 'u'),
  )?.[1]
  if (sender) {
    senders.add(sender)
    for (let i = start; i < lines.length; i++) {
      const body = lines[i].replace(timed, '')
      if (body !== lines[i] && body.startsWith(sender + ' '))
        lines[i] = body.slice(sender.length + 1).replace(quotePrefix, '')
    }
  }
  const offset = lines[start].indexOf('Lean · ')
  const header = lines[start].slice(offset)
  if (header.indexOf('Lean · ', 1) >= 0 || lines.slice(start + 1).some((line) => line.includes('Lean · ')))
    return { error: '偵測到多張文字卡，請只貼一張。' }
  const tier = header.startsWith(tierHeading)
  const count = Number(header.match(/ · (\d+) 家$/)?.[1])
  // Legacy stance cards have no count, so both footer lines are mandatory for them.
  const legacy = header === heading
  if (!legacy && (!count || header !== (tier ? tierHeading : heading) + ' · ' + count + ' 家'))
    return ambiguous
  // Unwrap first: a single answer may also be the end of the quotation.
  const open = lines[start].slice(0, offset).trimEnd().at(-1)
  let end = lines.length - 1
  if (open === '「' || open === '『' || open === '“') {
    const close = open === '「' ? '」' : open === '『' ? '』' : '”'
    end = lines.findIndex((line, index) => index > start && line.endsWith(close))
    if (end < 0) return ambiguous
    lines[end] = lines[end].slice(0, -1).trimEnd()
  }
  // A chat timestamp can split the heading, observation period and first
  // answer. Never skip a line within the answers themselves.
  let first = start + 1
  let cardPeriod = ''
  let timestamps = 0
  while (first < lines.length) {
    const stamp = lines[first].match(timeLine)
    if (stamp) {
      if (++timestamps > 2) return ambiguous
      if (stamp[1]) senders.add(stamp[1])
    } else if (!tier && !cardPeriod) {
      // Only a complete answer directly after a counted heading can
      // replace the date. Keep it in the row count and duplicate checks.
      if (!legacy && first === start + 1 && readAnswer(lines[first], labels, outlets)) {
        cardPeriod = undatedPeriod
        break
      }
      cardPeriod = lines[first]
    } else break
    first++
  }
  if (senders.size > 1) return ambiguous
  const dateError = { error: '請連同日期整段複製立場卡。' }
  let otherPeriod: string | undefined
  if (cardPeriod === undatedPeriod) {
    if (legacy) return dateError
    otherPeriod = undatedPeriod
  } else if (!tier && cardPeriod !== period) {
    const lastDay = new Date(cardPeriod.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00')
    if (!Number.isFinite(lastDay.getTime()) || observationPeriod(lastDay) !== cardPeriod) return dateError
    otherPeriod = cardPeriod
  }
  const n = legacy ? lines.indexOf(note, first) - first : count
  if (
    n < 1 ||
    n > outlets.length ||
    first + n - 1 > end ||
    (legacy && (first + n + 1 > end || lines[first + n + 1] !== reply))
  )
    return ambiguous
  const extra = lines.slice(0, start).concat(lines.slice(first + n))
  const answer = new Set<string>([...tierLabels, ...labels, ...oldMiddle])
  if (
    extra.some(
      (line) =>
        answer.has(line.slice(line.lastIndexOf(' ') + 1)) &&
        outlets.some((m) => m.name === line.slice(0, line.lastIndexOf(' '))),
    )
  )
    return ambiguous
  const values: readonly string[] = tier ? tierLabels : labels
  const rows: ScaleEntry[] = []
  for (const line of lines.slice(first, first + n)) {
    const row = readAnswer(line, values, outlets)
    if (!row || rows.some((r) => r.name === row.name)) return ambiguous
    rows.push(row)
  }
  return otherPeriod ? { tier, rows, otherPeriod } : { tier, rows }
}
