// Display subset of a private editorial run, for offline preview only.
export type AiQuestion = {
  prompt: string
  options: string[]
  sourceId: string
  quote: string
} & ({ kind: 'attitude' } | { kind: 'quiz'; correct: number; explanation: string })
export const tones = ['偏支持', '偏質疑', '多方並陳', '未見表態', '無法判斷'] as const
export type AiSource = {
  articleId?: number
  chars?: number
  headlineTone?: (typeof tones)[number]
  id: string
  medium: string
  url: string
  publishedAt: number
  excerpt: string
  tone: (typeof tones)[number]
  reading: { status: 'unknown'; reason: string } | { status: 'proposed'; quote: string; finding: string }
}
export type AiRound = {
  topic: string
  target: string
  version: string
  start: number
  end: number
  expiresAt: number
  generatedAt: number
  model: string
  sources: AiSource[]
  questions: AiQuestion[]
}
