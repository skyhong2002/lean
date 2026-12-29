import type { tones } from './play/aiTypes'

export type Tone = (typeof tones)[number]

// A reading of an article about a target. No ballot, score or reader identity.
export type LiveReference = {
  topic: string
  target: string
  start: number
  end: number
  generatedAt: number
  expiresAt: number
  model: string
  sources: {
    mediaId: string
    articleId: number
    url: string
    publishedAt: number
    chars: number
    headlineTone: Tone
    tone: Tone
    note?: string
  }[]
}
