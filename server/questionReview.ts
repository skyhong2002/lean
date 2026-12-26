import { isDeepStrictEqual } from 'node:util'
import { hasEvidence, type AnalysisScope } from './analysisScope.ts'

export type QuestionDraft = {
  scopeVersion: string
  prompt: string
  options: readonly string[]
  evidence: readonly { id: string; version: number; quote: string }[]
} & ({ kind: 'quiz'; correct: number; explanation: string } | { kind: 'attitude' })

// The editor supplies a separate saved copy, never an approval from the model.
export type EditorDecision = { reviewed: QuestionDraft } & (
  | { action: 'reject'; reason: string }
  | { action: 'approve'; humanReference: string; supported: boolean; neutral: boolean;
      viewpointsCovered: boolean; distinct: boolean }
)

function key(text: unknown) {
  return typeof text === 'string' ? text.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[?。]+$/, '').trim() : ''
}

function reject(reason: string) {
  return { status: 'rejected' as const, reason }
}

// Private comparison only. Recheck evidence even for a previously reviewed draft.
export function reviewQuestion(
  scope: AnalysisScope | null, draft: unknown, otherPrompts: readonly string[],
  now: number, decision?: EditorDecision,
) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return reject('草稿格式錯誤。')
  const { prompt, options, kind, correct, explanation, scopeVersion, evidence } = draft as Record<string, unknown>
  if (!scope || scopeVersion !== scope.version || !Array.isArray(evidence) ||
      !evidence.length || ![...evidence].every(item => hasEvidence(scope, item, now))) {
    return reject('目前沒有可核對全部引文的授權材料。')
  }
  if (!key(prompt) || otherPrompts.some(other => key(other) === key(prompt))) return reject('題文空白或重複。')
  const reserved = kind === 'attitude' ? ['略過', '尚未決定'] : ['略過並看解釋']
  if (!Array.isArray(options) || options.length < 2) return reject('選項不足。')
  const labels = [...options, ...reserved].map(key)
  if (labels.includes('') || new Set(labels).size !== labels.length) {
    return reject('選項空白、重複或與系統選項相同。')
  }
  const fields = ['scopeVersion', 'prompt', 'options', 'evidence', 'kind']
  if (kind === 'quiz') {
    fields.push('correct', 'explanation')
    if (typeof correct !== 'number' || !Number.isInteger(correct) || correct < 0 ||
        correct >= options.length || !key(explanation)) return reject('理解題須有單一答案及解釋。')
  } else if (kind !== 'attitude') return reject('題型不明。')
  if (Object.keys(draft).some(field => !fields.includes(field))) return reject('含有題型未允許的欄位。')

  if (!decision || !isDeepStrictEqual(decision.reviewed, draft)) return { status: 'pending' as const }
  if (decision.action === 'reject') return reject(decision.reason.trim() || '編輯退回。')
  if (decision.action !== 'approve' || !key(decision.humanReference) || decision.supported !== true ||
      decision.neutral !== true || decision.viewpointsCovered !== true || decision.distinct !== true) {
    return reject('請對照人工題，確認引文與題意相符、措辭中立、觀點完整且未重複。')
  }
  return { status: 'approved' as const }
}
