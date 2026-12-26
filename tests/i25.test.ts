import { describe, expect, it } from 'vitest'
import { sample } from '../server/sample'
import type { Channel, Entry } from '../src/community/types'
import type { Choice } from '../src/model'

function rows(channel: Channel, n: number, choice: Choice, id = 'cna'): Entry[] {
  return Array.from({ length: n }, () => ({
    period: '2026/11/01 – 2026/11/28', submittedAt: '2026-11-28T00:00:00Z',
    revision: 1, channel, answers: { [id]: [choice] },
  }))
}

describe('recruitment and sensitivity', () => {
  const main = [...rows('social', 20, 'skip'), ...rows('social', 10, 'unfamiliar')]
  const rest = [...rows('direct', 5, 'skip'), ...rows('direct', 5, 'unfamiliar'), ...rows('unknown', 10, 'unsure')]

  it('includes skips and unknown channels only for this medium, comparing all choices in percentage points', () => {
    const result = sample([...main, ...rest, ...rows('community', 80, 'skip', 'pts')], 'cna')
    expect(result?.channels).toEqual({ social: 30, direct: 10, unknown: 10, community: 0 })
    // Unsure rises from 10/50 to 10/20, more than the drop in skips.
    expect(result?.maxShift).toBeCloseTo(30)
  })

  it('suppresses the entire channel table for a small channel or a small complement', () => {
    expect(sample([...main, ...rest, ...rows('community', 4, 'skip')], 'cna')).toBeNull()
    expect(sample(main, 'cna')).toBeNull()
    expect(sample([], 'cna')).toBeNull()
  })

  it('does not pick an arbitrary primary channel when tied or dominated by unknowns', () => {
    const tied = [...rows('direct', 10, 'skip'), ...rows('direct', 20, 'unfamiliar')]
    const unknown = [...rows('unknown', 20, 'skip'), ...rows('unknown', 20, 'unfamiliar')]
    expect(sample([...main, ...tied], 'cna')?.maxShift).toBeNull()
    expect(sample([...main, ...unknown], 'cna')?.maxShift).toBeNull()
  })

  it('withholds comparison when either side is small or contains rare answers', () => {
    expect(sample([...main, ...rest.slice(1)], 'cna')?.maxShift).toBeNull()
    const rare = [...rows('direct', 19, 'skip'), ...rows('direct', 1, 'unfamiliar')]
    expect(sample([...main, ...rare], 'cna')?.maxShift).toBeNull()
    expect(sample([...rows('social', 29, 'skip'), ...rows('social', 1, 'unfamiliar'), ...rest], 'cna')?.maxShift).toBeNull()
  })

  it('distinguishes zero shift from an unavailable comparison', () => {
    const stable = [...rows('direct', 20, 'skip'), ...rows('direct', 10, 'unfamiliar')]
    expect(sample([...main, ...main, ...stable], 'cna')?.maxShift).toBe(0)
  })
})
