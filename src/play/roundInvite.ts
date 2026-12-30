import { ALL_MEDIA } from '../catalog'

// Sort by catalogue order. A recipient learns the shared names, never the
// order in which someone rated them, their ratings, or the sender's identity.
export function roundInvite(ids: readonly string[], tier = false) {
  const outlets = ALL_MEDIA.filter((item) => ids.includes(item.id)).map((item) => item.id)
  if (!ids.length || outlets.length !== ids.length) throw Error('無法建立媒體名單')
  return 'https://lean.comeout.tw/#/play/' + (tier ? 'tier/' : 'scale/') + outlets.join(',')
}

export function playInvite(hash: string) {
  const match = /^#\/play\/(scale|tier)\/([a-z0-9_,-]+)$/.exec(hash)
  if (!match || hash.length > 2048) return
  const ids = match[2].split(',')
  if (
    ids.length > ALL_MEDIA.length ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => ALL_MEDIA.some((item) => item.id === id))
  )
    return
  return { tier: match[1] === 'tier', ids }
}
