import { expect, it } from 'vitest'
import { posterDomain, siteEstimate } from '../server/posterSites'
import { ALL_MEDIA } from '../src/catalog'
import { rankedChannels } from '../src/insights/rankedChannels'

const month = '202611'
const domain = 'news.pts.org.tw'
const row = { domain, taiwanVisits: 1.8, taiwanBasis: 'measured', visitsSource: 'manual', taiwanCapped: false }
it('matches exact reviewed domains only, preserving separately reported subdomains', () => {
  const domains = ALL_MEDIA.map((m) => posterDomain(m.url))
  expect(new Set(domains).size).toBe(ALL_MEDIA.length)
  expect(domains).toEqual(
    expect.arrayContaining([...Object.keys(rankedChannels), 'money.udn.com', 'news.cnyes.com']),
  )
  expect(posterDomain('https://www.cna.com.tw/')).toBe('cna.com.tw')
  expect(posterDomain('https://news.tvbs.com.tw/')).toBe('tvbs.com.tw')
  expect(posterDomain('https://news.pts.org.tw/')).toBe(domain)
})

it('preserves the supplied Taiwan estimate and only the expected provenance', () => {
  const result = siteEstimate(domain, month, { month, sites: [{ ...row, ...{ visits: 3, topics: ['新聞'] } }] })
  expect(result).toEqual({ domain, visits: 1.8, taiwanBasis: 'measured', visitsSource: 'manual' })
})

it('never substitutes global totals, a fallback month, a cap or missing data', () => {
  for (const change of [
    { taiwanVisits: 0 },
    { taiwanVisits: -1 },
    { taiwanVisits: null },
    { taiwanVisits: Infinity },
    { taiwanBasis: 'bound' },
    { taiwanBasis: 'unknown' },
    { taiwanCapped: true },
    { domain: 'pts.org.tw' },
    { visitsSource: 'unknown' },
  ]) {
    expect(siteEstimate(domain, month, { month, sites: [{ ...row, ...change }] })).toEqual({
      domain,
      visits: null,
    })
  }
  expect(siteEstimate(domain, month, { month: '202610', sites: [row] }).visits).toBeNull()
  expect(siteEstimate(domain, month, { month, sites: [row, row] }).visits).toBeNull()
})
