import { expect, it } from 'vitest'
import { freezeScope } from '../server/analysisScope.ts'
import { reviewQuestion, type QuestionDraft } from '../server/questionReview.ts'

const now = 7 * 86_400_000
const grant = { approved: true, reference: 'test', startsAt: 0, expiresAt: now + 1 }
const scope = freezeScope({
  version: 'week', sources: ['測試報'], start: 0, end: now, exclusions: '排除轉載',
}, [{
  id: 'a', version: 2, source: '測試報', url: 'https://news.example/a', candidates: ['測試報'],
  publishedAt: 1, checkedAt: 2, period: { start: 0, end: now }, status: 'active',
  excerpt: '會議訂於週二舉行。', context: '公告', rationale: '原稿', duplicates: '無', gaps: '無',
  corrections: '無', license: grant, machine: grant,
}], now)
const evidence = [{ id: 'a', version: 2, quote: '會議訂於週二舉行' }]
const quiz: QuestionDraft = {
  scopeVersion: 'week', evidence, kind: 'quiz', prompt: '會議訂於哪天？', options: ['週一', '週二'],
  correct: 1, explanation: '公告寫明週二。',
}
const attitude: QuestionDraft = {
  scopeVersion: 'week', evidence, kind: 'attitude', prompt: '你是否支持這項安排？', options: ['支持', '反對'],
}
const approval = {
  action: 'approve' as const, reviewed: structuredClone(quiz), humanReference: 'manual-1',
  supported: true, neutral: true, viewpointsCovered: true, distinct: true,
}

it('requires a separate editorial decision and human comparison for the exact draft', () => {
  for (const draft of [quiz, attitude]) {
    expect(reviewQuestion(scope, draft, [], now).status).toBe('pending')
    expect(reviewQuestion(scope, draft, [], now, { ...approval, reviewed: structuredClone(draft) }).status).toBe('approved')
  }
  for (const patch of [{ humanReference: '' }, { neutral: false }, { supported: false },
    { viewpointsCovered: false }, { distinct: false }]) {
    expect(reviewQuestion(scope, quiz, [], now, { ...approval, ...patch }).status).toBe('rejected')
  }
  const rejection = { action: 'reject' as const, reviewed: quiz, reason: '請改寫題文' }
  expect(reviewQuestion(scope, quiz, [], now, rejection)).toEqual({ status: 'rejected', reason: rejection.reason })
  for (const decision of [approval, rejection]) {
    expect(reviewQuestion(scope, { ...quiz, prompt: '公告指定哪一天？' }, [], now, decision).status).toBe('pending')
  }
})

it('checks all citations and current authorization even after approval', () => {
  expect(reviewQuestion(null, quiz, [], now, approval).status).toBe('rejected')
  expect(reviewQuestion(scope, quiz, [], now + 1, approval).status).toBe('rejected')
  for (const patch of [{ scopeVersion: 'other' }, { evidence: [] }, { evidence: [{ ...evidence[0], version: 1 }] },
    { evidence: [...evidence, { ...evidence[0], quote: '週一' }] }]) {
    expect(reviewQuestion(scope, { ...quiz, ...patch }, [], now, approval).status).toBe('rejected')
  }
})

it('separates quiz keys from unscored judgments and checks wording before review', () => {
  expect(reviewQuestion(scope, quiz, [' 會議訂於哪天? '], now).status).toBe('rejected')
  for (const draft of [null, { ...quiz, correct: 2 }, { ...quiz, explanation: '' },
    { ...quiz, approved: true }, { ...quiz, options: ['週二', ' 週二'] },
    { ...attitude, correct: 0 }, { ...attitude, score: [0, 1] }, { ...attitude, options: ['支持', '略過'] }]) {
    expect(reviewQuestion(scope, draft, [], now).status).toBe('rejected')
  }
})
