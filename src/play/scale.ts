import type { ReactNode } from 'react'
import type { Media } from '../model'
export const labels = ['明顯偏藍', '稍偏藍', '多元', '稍偏綠', '明顯偏綠'] as const
export const outletScope: Partial<Record<string, string>> = {
  yahoo: '只評 Yahoo 自製稿',
  today_line_me: '看平台選了哪些報導',
  yam: '看平台選了哪些報導',
}
export type Point = 0 | 1 | 2 | 3 | 4
export type Ratings = Partial<Record<string, Point | 'skip'>>
export type ScaleProps = {
  picker: ReactNode
  clear: () => void
  correction?: string
  removesFromCard?: boolean
  editingSkip?: boolean
  media: readonly Media[]
  current: Media
  jumpId?: number
  ratings: Ratings
  rate: (id: string, value: Ratings[string]) => void
  next: (id: string, value: Point | 'skip') => void
  select: (id: string) => void
  news: (id: string) => void
}
