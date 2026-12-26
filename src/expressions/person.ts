import type { Expression } from './types.ts'

function formatObservation(medium: string, choiceId: string, target = '') {
  const outlet = medium.trim()
  const name = target.trim().replace(/\s+/gu, ' ')
  if (!outlet || !name) return ''

  const reports = `我讀到的「${outlet}」報導`
  switch (choiceId) {
    case 'favorable': return `我覺得「${outlet}」的報導較支持「${name}」。`
    case 'critical': return `我覺得「${outlet}」的報導較常批評「${name}」。`
    case 'mixed': return `${reports}中，對「${name}」有支持也有批評。`
    case 'unmentioned': return `${reports}中，未提及「${name}」。`
    case 'unknown': return `我無法判斷「${outlet}」的報導對「${name}」的態度。`
    default: return ''
  }
}

export const person: Expression = {
  id: 'person',
  title: '媒體如何報導人物',
  targetLabel: '公眾人物姓名',
  question: '這段期間，你覺得各家媒體如何報導這位公眾人物？',
  description: '請先填寫一位公眾人物的姓名，再依你讀過的報導回答。這是你的閱讀感受，不代表你是否支持這位人物，也不是自動分析的結果。',
  choices: [
    { id: 'favorable', label: '較支持' },
    { id: 'critical', label: '較常批評' },
    { id: 'mixed', label: '混合（有支持也有批評）' },
    { id: 'unmentioned', label: '未提及' },
    { id: 'unknown', label: '無法判斷' },
  ],
  format: formatObservation,
}
