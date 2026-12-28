import { describe, expect, it } from 'vitest'
import { freezeScope, hasEvidence, validProposals, type AnalysisMaterial } from '../server/analysisScope'

const end = 7 * 86_400_000
const rule = { version: 'weekly', sources: ['甲', '乙'], start: 0, end, exclusions: '排除轉載' }
const item: AnalysisMaterial = {
  id: 'a', version: 2, source: '甲', url: 'https://news.example/a', publishedAt: 0, checkedAt: end,
  excerpt: '會議延期，會議未取消', status: 'active', period: { start: 0, end: end + 1 },
  context: '會議公告', candidates: ['甲'], rationale: '原始公告', duplicates: '無', gaps: '未知', corrections: '已更正',
  license: { approved: true, reference: 'read', startsAt: end, expiresAt: end + 10 },
  machine: { approved: true, reference: 'analysis', startsAt: end, expiresAt: end + 5 },
}
const evidence = { id: 'a', version: 2, quote: '會議延期' }

describe('frozen editorial selection', () => {
  it('keeps an immutable copy with coverage including missing media', () => {
    const input = { ...item }
    const scope = freezeScope(rule, [input], end)!
    input.excerpt = ''
    expect(scope.coverage).toEqual([{ source: '甲', count: 1 }, { source: '乙', count: 0 }])
    expect(Object.isFrozen(scope.materials[0])).toBe(true)
    expect(hasEvidence(scope, evidence, end)).toBe(true)
  })

  it('requires a closed week or full Taipei calendar month', () => {
    const start = Date.parse('2028-02-01T00:00:00+08:00')
    const next = Date.parse('2028-03-01T00:00:00+08:00')
    const row = { ...item, publishedAt: start, checkedAt: next, period: { start, end: next },
      license: { ...item.license, expiresAt: next + 10 }, machine: { ...item.machine, expiresAt: next + 5 } }
    expect(freezeScope({ ...rule, start, end: next }, [row], next)).toBeTruthy()
    expect(freezeScope({ ...rule, start, end: next - 1 }, [row], next)).toBeNull()
    expect(freezeScope({ ...rule, start: 1, end: end + 1 }, [{ ...item, publishedAt: 1 }], end)).toBeNull()
  })

  it('rejects ineligible items, missing approvals and ambiguous revisions as a batch', () => {
    for (const patch of [{ source: '丙' }, { publishedAt: end }, { status: 'withdrawn' as const },
      { machine: { ...item.machine, approved: false } }, { machine: { ...item.machine, reference: '' } },
      { license: { ...item.license, approved: false } }]) {
      expect(freezeScope(rule, [item, { ...item, id: 'b', ...patch }], end)).toBeNull()
    }
    expect(freezeScope(rule, [item, { ...item, version: 1 }], end)).toBeNull()
    expect(freezeScope(rule, [], end)).toBeNull()
    expect(freezeScope({ ...rule, exclusions: ' ' }, [item], end)).toBeNull()
  })
})

describe('untrusted article proposals', () => {
  const scope = freezeScope(rule, [item, { ...item, id: 'b' }], end)!
  const proposed = { ...evidence, scopeVersion: rule.version, status: 'proposed', finding: '延期' }
  const unknown = { id: 'b', version: 2, scopeVersion: rule.version, status: 'unknown', reason: '資訊不足' }

  it('requires a unique literal quote from the specified revision during both approvals', () => {
    for (const patch of [{ quote: '會議' }, { quote: '取消會議' }, { quote: '' }, { quote: 1 },
      { version: 1 }, { id: 'c' }, { url: item.url }]) {
      expect(hasEvidence(scope, { ...evidence, ...patch }, end)).toBe(false)
    }
    expect(hasEvidence(scope, evidence, end - 1)).toBe(false)
    expect(hasEvidence(scope, evidence, end + 5)).toBe(false)
  })

  it('accepts complete batches with explicit abstentions and no extra claims', () => {
    expect(validProposals(scope, [unknown, proposed], end)).toBe(true)
    expect(validProposals(scope, [unknown, proposed], end + 5)).toBe(false)
    for (const rows of [[proposed], [unknown, unknown], [unknown, null], [unknown, { ...proposed, quote: '' }],
      [unknown, { ...proposed, scopeVersion: 'old' }], [proposed, { ...unknown, reason: '' }],
      [proposed, { ...unknown, finding: '結論' }]]) {
      expect(validProposals(scope, rows, end)).toBe(false)
    }
  })
})

it('uses the selected news brands and verified channel identities for future proposals',async()=>{
  const {freezeRankedScope} = await import('../server/analysisScope')
  const {matchSources} = await import('../server/roster')
  const roster = matchSources({month:'202611',fetchedAt:'2026-12-01T00:00:00Z',sites:[
    {domain:'setn.com',rank:1,name:'三立',taiwanVisits:1,taiwanBasis:'measured'},
  ]},[{media:'setn',sourceKind:'publisher',tagDomains:['setn.com']}])
  const material = {...item,source:'tag:setn',candidates:['tag:setn']}
  const scope = freezeRankedScope(roster,rule,[material],end)!
  expect(scope.version).toContain(roster.version)
  expect(scope.coverage).toContainEqual({source:'tag:setn',count:1})
  expect(scope.coverage).toContainEqual({source:'youtube:'+roster.sites[0].channels[0].youtubeId,count:0})
  expect(freezeRankedScope(roster,rule,[item],end)).toBeNull()
  const source='youtube:'+roster.sites[0].channels[0].youtubeId
  const withoutTag=matchSources(roster,[])
  expect(freezeRankedScope(withoutTag,rule,[{...material,source,candidates:[source]}],end)?.coverage)
    .toContainEqual({source,count:1})
  expect(freezeRankedScope(withoutTag,rule,[material],end)).toBeNull()
})

it('does not admit talk-show references or external-only videos as editorial inputs', async () => {
  const {freezeRankedScope} = await import('../server/analysisScope')
  const {matchSources} = await import('../server/roster')
  const sites = ['tw.news.yahoo.com','n.yam.com','worldjournal.com','today.line.me'].map((domain,i)=>({
    domain,rank:i+1,name:domain,taiwanVisits:1,taiwanBasis:'measured'
  }))
  const roster = matchSources({month:'202611',fetchedAt:'2026-12-01T00:00:00Z',sites},[])
  const source='youtube:UCmMnzrvnsSnv-0u9M1Rxiqw'
  expect(freezeRankedScope(roster,rule,[{...item,source,candidates:[source]}],end)?.coverage)
    .toEqual([{source,count:1}])
})
