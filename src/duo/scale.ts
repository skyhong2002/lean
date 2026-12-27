import type { Media } from '../model'
export const labels = ['明顯偏藍', '稍偏藍', '兩邊相近', '稍偏綠', '明顯偏綠'] as const
export type Point = 0 | 1 | 2 | 3 | 4
export type Ratings = Partial<Record<string, Point | 'skip'>>
export type ScaleProps = {
  media: readonly Media[]
  current: Media
  jumpId?: number
  ratings: Ratings
  rate: (id: string, value: Point | 'skip') => void
  next: (id: string) => void
  select: (id: string) => void
  news: (id: string) => void
}
