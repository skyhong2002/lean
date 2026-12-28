import { playChannels } from './roster.ts'
import { extraChannels } from '../src/play/extraChannels.ts'

export function posterChannels(ranked: string[]) {
  return { ...extraChannels, ...playChannels(ranked) }
}

export function channelMapKey(roster: ReturnType<typeof posterChannels>) {
  return Object.entries(roster)
    .flatMap(([id, channels]) => channels.map((c) => [id, 'id' in c ? c.id : '', c.youtubeId].join('/')))
    .sort()
    .join('|')
}
