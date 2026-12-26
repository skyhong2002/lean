import type { Expression } from './types.ts'

function formatAlignment(medium: string, choiceId: string) {
  const name = medium.trim()
  if (!name) return ''
  const views = `就我讀到的報導來看，「${name}」呈現的觀點`
  switch (choiceId) {
    case 'close': return `${views}通常和我的看法接近。`
    case 'opposite': return `${views}通常和我的看法相左。`
    case 'depends': return `${views}是否和我的看法接近，視議題而定。`
    case 'unknown': return `我難以比較「${name}」報導中的觀點和自己的看法。`
    default: return ''
  }
}

export const alignment: Expression = {
  id: 'alignment',
  title: '觀點與我',
  question: '回想這段期間讀到的報導，這家媒體呈現的觀點通常和你的看法接近嗎？',
  description: '只比較你讀到的觀點和自己的看法。這題和媒體傾向、喜好、推薦分開記錄。你不必填寫政黨偏好，Lean 也不會推算你的政治傾向。',
  choices: [
    { id: 'close', label: '接近' },
    { id: 'opposite', label: '相左' },
    { id: 'depends', label: '視議題而定' },
    { id: 'unknown', label: '難以比較' },
  ],
  format: formatAlignment,
}
