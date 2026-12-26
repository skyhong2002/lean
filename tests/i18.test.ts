import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Consent, readReceipt } from '../src/community/Consent'
import { VERSION, type Snapshot } from '../src/community/types'
import { observationPeriod, type Answers } from '../src/model'
import { MEDIA } from '../src/catalog'

const period = observationPeriod()
const prior = observationPeriod(new Date(Date.now() - 86400_000))
const answers = { [MEDIA[0].id]: ['skip'] } as const
const snapshot: Snapshot = { active: true, current: null, windows: [], reports: [], paused: false }

function render(state = snapshot, draft: Answers = answers) {
  return renderToStaticMarkup(createElement(Consent, {
    period, media: MEDIA, answers: draft, snapshot: state, refresh: vi.fn(),
  }))
}

afterEach(() => vi.unstubAllGlobals())

it('starts without consent or storage writes and requires fresh consent for edits', () => {
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { length: 0, setItem })
  for (const html of [render(), render({ ...snapshot, current: { channel: 'direct', revision: 1 } })]) {
    expect(html).toContain('type="checkbox"')
    expect(html).not.toContain('checked=""')
    expect(html).toMatch(/<button [^>]*disabled=""[^>]*>(提交|更新)回答/)
    expect(html).toContain(period)
    expect(html).toContain(VERSION)
    expect(html).toContain('90 天')
    expect(html).toContain('遺失憑證')
  }
  expect(setItem).not.toHaveBeenCalled()
})

it('keeps prior withdrawals available with no draft and collection disabled, without rendering the credential', () => {
  const key = 'lean.community.' + VERSION + '.' + prior
  const receipt = 'abc123ef'.repeat(8)
  vi.stubGlobal('localStorage', { length: 1, key: () => key, getItem: (id: string) => id === key ? receipt : null })
  expect(readReceipt(prior)).toBe(receipt)
  expect(readReceipt(period)).toBeNull()
  const html = render({ ...snapshot, active: false }, {})
  expect(html).toContain(prior)
  expect(html).toContain('撤回回答')
  expect(html).not.toContain('type="checkbox"')
  expect(html).not.toContain(receipt)
})

it('ignores malformed and inaccessible receipts', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'corrupt' })
  expect(readReceipt(period)).toBeNull()
  vi.stubGlobal('localStorage', { getItem: () => { throw Error() } })
  expect(readReceipt(period)).toBeNull()
})
