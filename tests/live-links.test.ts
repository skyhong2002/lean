import { expect, it } from 'vitest'
import { previousPath } from '../src/lab/links'

it('keeps short invitations live and retains older tools and longer ballot links', () => {
  for (const hash of ['', '#readers', '#friends', '#map', '#/public', '#/contribute', '#/contribute/pts,tvbs']) {
    expect(previousPath(hash)).toBe('')
  }
  for (const hash of ['#/topics', '#/studio', '#/insights', '#/contribute/pts', '#/contribute/cna,pts,tvbs,ltn,udn,setn']) {
    expect(previousPath(hash)).toBe('/previous/' + hash)
  }
  expect(previousPath('#//example.org')).toBe('')
})
