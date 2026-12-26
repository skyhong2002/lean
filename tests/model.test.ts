import { describe, expect, it } from 'vitest'
import { MEDIA } from '../src/catalog'
import { OPTIONS, observationPeriod, setAnswer, summary, toggleChoice, type Answers, type Choice } from '../src/model'
import { selectedRows, entryUrl, nativePayload } from '../src/exportData'
import { newMetrics, recordCompletion, recordShare } from '../src/metrics'

describe('ballot', () => {
  it('keeps a stable order for multiple labels and toggles one off', () => {
    expect(toggleChoice(['white', 'red'], 'blue')).toEqual(['blue', 'white', 'red'])
    expect(toggleChoice(['green', 'red'], 'red')).toEqual(['green'])
    expect(toggleChoice(['blue'], 'blue')).toEqual([])
  })

  it('separates the different reasons for not choosing a direction', () => {
    const alternatives: Choice[] = ['varies', 'unclear', 'unsure', 'unfamiliar', 'skip']
    for (const option of alternatives) {
      expect(toggleChoice(['blue', 'green'], option)).toEqual([option])
      for (const {id} of OPTIONS) {
        expect(toggleChoice([option], id)).toEqual(id === option ? [] : [id])
      }
    }
  })

  it('counts unique media, keeps skips separate and removes every label on reset', () => {
    const answers: Answers = {cna: ['blue', 'white'], pts: ['skip'], udn: ['unsure']}
    const s = summary(MEDIA, answers)
    expect(s.answered).toHaveLength(2)
    expect(s.groups).toHaveLength(3)
    expect(s.pending).toHaveLength(5)
    expect(s.skipped).toHaveLength(1)
    expect(summary(MEDIA, setAnswer(answers, 'cna', [])).groups).toHaveLength(1)
    expect(answers.cna).toHaveLength(2)
  })

  it('uses a 28-day inclusive recall period in Taiwan across year boundaries', () => {
    expect(observationPeriod(new Date('2025-12-31T16:00:00Z'))).toBe('2025/12/05 – 2026/01/01')
    expect(observationPeriod(new Date('2024-03-01T00:00:00Z'))).toBe('2024/02/03 – 2024/03/01')
  })
})

describe('share boundary', () => {
  it('exports only chosen, answered rows and updates after edits', () => {
    const answers: Answers = {cna: ['green'], pts: ['skip'], udn: ['unfamiliar']}
    const selected = new Set(['cna','pts','unknown'])
    expect(selectedRows(MEDIA, answers, selected)).toEqual([{name:'中央社',labels:['偏綠']}])
    expect(selectedRows(MEDIA, setAnswer(answers,'cna',[]), selected)).toEqual([])
    expect(selectedRows(MEDIA, answers, new Set())).toEqual([])
  })

  it('shares the clean app root, never a private path, query, fragment or credentials', () => {
    expect(entryUrl('https://person:p@example.org/lean/index.html?token=x#secret', '/lean/')).toBe('https://example.org/lean/')
    expect(entryUrl('https://example.org/user/private/form')).toBe('https://example.org/')
    expect(entryUrl('file:///Users/me/lean/index.html')).toBe('')
    expect(nativePayload(null,'example','')).toEqual({text:'example'})
  })

  it('falls back to text if image sharing cannot be used', () => {
    const file = new File(['x'], 'test.png')
    const url = 'https://example.org/'
    for (const supported of [undefined, () => false, () => { throw new Error() }]) {
      expect(nativePayload(file,'selected',url,supported)).toEqual({text:'selected',url})
    }
    expect(nativePayload(file,'selected',url,()=>true)).toMatchObject({files:[file],url})
  })
})

it('takes completion metrics only at first completion, even for all skipped', () => {
  const trial = { ...newMetrics(), startedAt: 0 }
  const first = recordCompletion(trial, 100, 8, 0, 8)
  expect(first).toMatchObject({completedMs:100,allSkipped:true,unfamiliar:0})
  expect(recordCompletion(first, 200, 6, 2, 8)).toBe(first)
  const empty = newMetrics()
  expect(recordCompletion(empty, 10, 0, 0, 8)).toBe(empty)
})

it('counts an abandoned preview once and never counts an export as cancellation', () => {
  const open = recordShare(newMetrics(), 'previews')
  const cancelled = recordShare(open, 'exitPreview')
  expect(cancelled.cancelled).toBe(1)
  expect(recordShare(cancelled, 'exitPreview').cancelled).toBe(1)
  expect(recordShare(recordShare(open, 'downloads'), 'exitPreview').cancelled).toBe(0)
  expect(recordShare(recordShare(open, 'nativeCancelled'), 'exitPreview').cancelled).toBe(1)
})
