import type { Expression } from './types.ts'

function formatRecommendation(medium: string, choiceId: string) {
  const name = medium.trim()
  if (!name) return ''
  switch (choiceId) {
    case 'yes': return `我推薦朋友看「${name}」。`
    case 'maybe': return `我會視情況決定是否推薦朋友看「${name}」。`
    case 'no': return `我不推薦朋友看「${name}」。`
    case 'unsure': return `我目前無法回答是否會推薦朋友看「${name}」。`
    default: return ''
  }
}

export const recommend: Expression = {
  id: 'recommend',
  title: '我推薦與不推薦的媒體',
  question: '回想這段期間，你會推薦朋友看這家媒體嗎？',
  description: '喜歡看和願意推薦是兩回事。改答不會影響你的喜好清單或對媒體的觀察。',
  choices: [
    { id: 'yes', label: '推薦' },
    { id: 'maybe', label: '視情況' },
    { id: 'no', label: '不推薦' },
    { id: 'unsure', label: '無法回答' },
  ],
  format: formatRecommendation,
}
