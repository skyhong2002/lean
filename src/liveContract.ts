// A new policy identifier is required if the public release or retention terms change.
export const LIVE_POLICY = 'live-v1'
export const LIVE_DAYS = 90

export type LiveKind = 'scale' | 'tiers'
export type LivePublic = {
  active: boolean
  rows: { mediaId: string; counts: number[] }[]
}
export type LiveMine = {
  active: boolean
  answers: Record<string, number>
  revision: number
}
export type LiveSubmission = {
  policy: typeof LIVE_POLICY
  consent: true
  answers: Record<string, number>
  revision: number
}
