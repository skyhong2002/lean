import type { Expression } from './types.ts'

const stances = [
  { id: 'support', label: '我支持' },
  { id: 'oppose', label: '我反對' },
] as const

export function supportStance(choiceId: string) {
  return stances.find(choice => choice.id === choiceId)?.label
}

export const support: Expression = {
  id: 'support',
  title: '支持或反對',
  question: '這段時間，你支持或反對哪些媒體？',
  description: '這是你對媒體整體的態度。支持一家媒體不代表同意它的所有報導，也不代表支持特定政黨。保留與略過都不會列入分享。',
  choices: [
    ...stances,
    { id: 'reserve', label: '保留意見' },
    { id: 'skip', label: '略過' },
  ],
  format(medium, choiceId) {
    const name = medium.trim()
    const stance = supportStance(choiceId)
    return name && stance ? `${stance}「${name}」` : ''
  },
}
