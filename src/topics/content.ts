import type { Material } from '../../server/curation.ts'
import type { AgendaItem } from './Agenda.tsx'
import type { PollSpec } from './Poll.tsx'
import type { RelatedLink } from './Related.tsx'
import type { QuizItem } from './Quiz.tsx'
import type { Statement } from './Statements.tsx'
import type { Evidence } from './Background.tsx'

export type Reading = Pick<Material,'id'|'version'|'status'|'source'|'url'|'excerpt'|'context'> & {
  license: Omit<Material['license'],'reference'>
}
export type Topic = {
  poll: PollSpec & AgendaItem
  evidence: Evidence[]
  statements: Statement[]
  quiz: QuizItem[]
  related: RelatedLink[]
}
export type Content = {materials:Reading[]; topics:Topic[]}
