import type { Answers, Choice, Media } from '../model.ts'

export const VERSION = 'media-v1'
export const CHANNELS = ['direct','social','community','unknown'] as const
export type Channel = typeof CHANNELS[number]
export type Submission = { answers: Answers; channel: Channel; revision: number }
export type Entry = Submission & { period:string; submittedAt:string }
export type WindowInfo = { period:string; version:string; recruitment:string; start:string; end:string; updatedAt:string }
export type Report = {
  id:string; total:number; counts:Record<Choice,number>
  sample: { channels:Partial<Record<Channel, number>>; maxShift:number|null } | null
}
export type Snapshot = { active:boolean; withdrawn?:boolean; windows:WindowInfo[]; current:Omit<Submission,'answers'>|null; reports:Report[]; paused:boolean }
export type BallotProps = { period:string; answers:Answers; media:readonly Media[] }
