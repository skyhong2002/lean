import { it,expect } from 'vitest'
import { publish,content } from '../server/content.ts'

it('only hands out the currently licensed excerpt and keeps editorial records private',()=>{
  const item = {
    id:'doc',version:1,source:'Lean',url:'https://github.com/skyhong2002/lean',status:'active' as const,
    excerpt:'同一家媒體，為什麼不同讀者會有不同印象？',context:'專案說明',publishedAt:1,checkedAt:2,
    period:{start:0,end:3},candidates:['Lean'],rationale:'選材',duplicates:'無',gaps:'未涵蓋',corrections:'無',
    license:{approved:true,reference:'private',startsAt:1,expiresAt:10},
  }
  const bundle={materials:[item],topics:[]}
  const out=publish(bundle,3)
  expect(out.materials[0].excerpt).toBe(item.excerpt)
  expect(JSON.stringify(out)).not.toMatch(/private|選材|candidates/)
  expect(publish(bundle,10)).toEqual(content())
})

it('never promotes a scheduled, unapproved or withdrawn topic, or its rejected questions',()=>{
  const row = {
    approved:true,
    poll:{id:'one',version:1,subject:'subject',status:'published' as const,publishedAt:1,
      opensAt:2,closesAt:5,choices:['a','b'],question:'question',multiple:false,activity24h:null},
    evidence:[{title:'Lean',kind:'fact' as const,url:'https://github.com/skyhong2002/lean',context:'context',locator:'README',date:'2026-12-26'}],
    statements:[],related:[],
    quiz:[{approved:false,disputed:false,prompt:'private',options:[],correct:0,url:'',explanation:''}]
  }
  const input={topics:[row],materials:[]}
  expect(publish(input,1).topics).toHaveLength(0)
  expect(publish(input,2).topics[0].quiz).toEqual([])
  expect(publish(input,5).topics).toHaveLength(0)
  const invalid = {...row.evidence[0],date:'2026-02-30'}
  expect(publish({...input,topics:[{...row,evidence:[invalid]}]},2).topics).toEqual([])
  const mixed = {...row,evidence:[invalid,...row.evidence]}
  expect(publish({...input,topics:[mixed]},2).topics[0].evidence).toEqual(row.evidence)
  // A private draft may have no evidence yet. It must not break the live listing.
  const draft = JSON.parse(JSON.stringify({approved:false,poll:{...row.poll,id:'draft'}}))
  const listing = publish({...input,topics:[draft,row]},2)
  expect(listing.topics.map(topic=>topic.poll.id)).toEqual(['one'])
  draft.approved = true
  expect(publish({...input,topics:[draft,row]},2)).toEqual(listing)
  row.approved=false
  expect(publish(input,2).topics).toHaveLength(0)
  expect(publish({...input,topics:[{...row,approved:true,poll:{...row.poll,status:'withdrawn'}}]},2).topics).toHaveLength(0)
})
