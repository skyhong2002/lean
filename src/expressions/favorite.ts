import type { Expression } from './types.ts'

const like = { id: 'like', label: '我喜歡看' }

function formatFavorite(medium: string, choiceId: string) {
  const name = medium.trim()
  return choiceId === like.id && name ? `${like.label}「${name}」` : ''
}

export const favorite: Expression = {
  id: 'favorite',
  title: like.label,
  question: '這段時間，你喜歡看哪些媒體？',
  description: '可以收藏多家媒體，沒有偏好也可以全部留白。收藏只表示閱讀偏好，不代表推薦或政治立場。',
  choices: [like],
  format: formatFavorite,
}
