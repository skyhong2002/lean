// Reviewed public documents only. Use the publication date (YYYY-MM-DD)
// and include any distinct event date and scope in the context.
export type Evidence = {
  title: string
  url: string
  date: string
  kind: 'fact' | 'claim' | 'disputed' | 'correction'
  context: string
  locator: string
}

export const labels = { fact: '已確認事實', claim: '當事方主張', disputed: '仍有爭議', correction: '修正紀錄' }

export function usable({ title, url, date, kind, context, locator }: Evidence) {
  if (!Object.hasOwn(labels, kind) || ![title, context, locator, date, url].every(s => typeof s === 'string' && s.trim())) return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    !new Date(date).toISOString().startsWith(date)) return false
  if (!/^https:\/\/[^/]/i.test(url) || /[\s\\]/.test(url)) return false
  try {
    const link = new URL(url)
    return !link.username && !link.password
  } catch { return false }
}
