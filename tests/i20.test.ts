import { describe, expect, it } from 'vitest'
import { distribution } from '../server/distribution'
import type { Entry } from '../src/community/types'
import type { Answers } from '../src/model'

function entries(n: number, answers: Answers): Entry[] {
  return Array.from({ length: n }, () => ({
    answers, channel: 'unknown', revision: 1,
    period: '2026/11/01 – 2026/11/28', submittedAt: '2026-11-28T00:00:00Z',
  }))
}

describe('public response distributions', () => {
  it('counts each selection against replies to that medium, including explicit skips', () => {
    const reports = distribution([
      ...entries(5, { cna: ['blue', 'green'] }),
      ...entries(5, { cna: ['unsure'] }),
      ...entries(5, { cna: ['unfamiliar'] }),
      ...entries(5, { cna: ['skip'] }),
      ...entries(19, { pts: ['red'] }),
    ])
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({
      id: 'cna', total: 20,
      counts: { blue: 5, green: 5, white: 0, red: 0, varies: 0, unclear: 0, unsure: 5, unfamiliar: 5, skip: 5 },
    })
  })

  it('recomputes after a replacement and suppresses the medium after withdrawal', () => {
    const rows = [...entries(10, { pts: ['varies'] }), ...entries(10, { pts: ['unclear'] })]
    expect(distribution(rows)[0].counts.varies).toBe(10)
    rows[0] = { ...rows[0], answers: { pts: ['unclear'] }, revision: 2 }
    expect(distribution(rows)[0]).toMatchObject({ total: 20, counts: { varies: 9, unclear: 11 } })
    expect(distribution(rows.slice(1))).toEqual([])
    expect(distribution([])).toEqual([])
  })

  it.each([4, 16, 20])('withholds the whole distribution when %i of 20 select blue', n => {
    const rows = [...entries(10, { cna: ['red'] }), ...entries(10, { cna: ['white'] })]
    rows.forEach((entry, i) => {
      if (i < n) entry.answers = { cna: ['blue', ...entry.answers.cna!] }
    })
    expect(distribution(rows)).toEqual([])
  })
})
