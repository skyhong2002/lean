export const roundSize = 5

// Keep the live roster's order, or the reader's order for a custom selection.
// A directly requested outlet comes first, even when it is outside the top five.
export function outletRound(roster: readonly string[], key?: string, ids?: readonly string[]) {
  const valid = new Set(roster)
  const chosen = [...new Set([...(key ? [key] : []), ...(ids ?? roster)])].filter((id) => valid.has(id))
  return ids && chosen.length ? chosen : (chosen.length ? chosen : roster).slice(0, roundSize)
}

export function nextRound(roster: readonly string[], seen: (id: string) => boolean) {
  return roster.filter((id) => !seen(id)).slice(0, roundSize)
}
