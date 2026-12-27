import { readRound } from '../round'

// Earlier ballot cards could link to one outlet or as many as eight.
export function previousPath(hash: string) {
  const length = readRound(hash).length
  if (length === 1 || length > 5 || ['#/topics', '#/studio', '#/insights', '#login-error'].includes(hash))
    return '/previous/' + hash
  return ''
}
