import { ALL_MEDIA } from './catalog'
import { CARD_SIZE } from './card'

// Explicit invitations contain only the public roster, in directory order.
// Never serialize an answer, a click sequence or an identifier for the sender.
const prefix = '#/contribute/'
export function roundHash(ids: readonly string[]) {
  if (!ids.length || ids.length > CARD_SIZE) return ''
  const ordered = ALL_MEDIA.filter(m => ids.includes(m.id)).map(m => m.id)
  return ordered.length === ids.length ? prefix + ordered.join(',') : ''
}

export function readRound(hash: string) {
  if (!hash.startsWith(prefix) || hash.length > 256) return []
  const ids = hash.slice(prefix.length).split(',')
  return roundHash(ids) ? ids : []
}
