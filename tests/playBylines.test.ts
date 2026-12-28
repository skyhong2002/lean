import { expect, it } from 'vitest'
import { yahooCredit } from '../server/playBylines'

it('requires an exact article credit and ignores the platform name', () => {
  const article = (name: string) =>
    '<script type="application/ld+json">' +
    JSON.stringify({
      '@type': 'NewsArticle',
      headline: 'A  B',
      publisher: { name: 'Yahoo即時新聞' },
      author: { '@type': 'Organization', name },
    }) +
    '</script>'
  expect(yahooCredit(article('Yahoo即時新聞'), 'A B')).toBe('Yahoo即時新聞')
  expect(yahooCredit(article('Yahoo即時新聞'), 'C')).toBe('changed')
  expect(yahooCredit(article('other'), 'A B')).toBeUndefined()
  expect(yahooCredit('<script type="application/ld+json">{</script>', 'A B')).toBeUndefined()
})
