import type { KeyboardEvent, ReactNode } from 'react'
import type { Media } from '../model'
export const labels = ['明顯偏藍', '稍偏藍', '多方並陳', '稍偏綠', '明顯偏綠'] as const
export const outletScope: Partial<Record<string, string>> = {
  yahoo: '只評 Yahoo 自製稿',
  today_line_me: '看平台選了哪些報導',
  yam: '看平台選了哪些報導',
}
export type Point = 0 | 1 | 2 | 3 | 4
export type Ratings = Partial<Record<string, Point | 'skip'>>
// Avoid summoning the on-screen keyboard when opening the picker by touch.
export function focusPicker(dialog: HTMLDialogElement) {
  if (window.matchMedia('(pointer: fine)').matches)
    dialog.querySelector<HTMLInputElement>(':scope > input[type=search]')?.focus({ preventScroll: true })
}

// Skip the filter controls without intercepting an IME candidate choice.
export function pickerKey(e: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) {
  const input = e.currentTarget instanceof HTMLInputElement
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return
  if ((input && e.key === 'ArrowUp') || (!input && e.key === 'Enter')) return
  if (
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.nativeEvent.isComposing ||
    e.nativeEvent.keyCode === 229
  )
    return
  const dialog = e.currentTarget.closest('dialog, .pl-directory')
  if (!dialog) return
  const rows = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.pl-pick'))
  if (!rows.length || (e.key === 'Enter' && rows.length !== 1)) return
  e.preventDefault()
  if (e.key === 'Enter') {
    if (!e.repeat) rows[0].click()
    return
  }
  const index = rows.findIndex((row) => row === e.currentTarget)
  const next = index + (e.key === 'ArrowDown' ? 1 : -1)
  const target = next < 0 ? dialog.querySelector<HTMLInputElement>('input[type=search]') : rows[next]
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'nearest' })
}

export type ScaleProps = {
  side?: boolean
  draftHint?: string
  period: string
  picker: ReactNode
  clear?: () => void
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
