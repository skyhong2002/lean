import { usable } from '../src/topics/evidence.ts'
import { readFileSync } from 'node:fs'
import { currentMaterials, type Material } from './curation.ts'
import type { Topic, Content } from '../src/topics/content.ts'

// A local editor controls this document. The topic records must be wholly
// approved for public release. Never send the private article review records.
type Bundle = {materials:Material[]; topics:(Topic & {approved:boolean})[]}
export function publish(bundle:Bundle, now:number):Content {
  const materials = currentMaterials(bundle.materials,now).map(({id,version,status,source,url,excerpt,context,license}) =>
    ({id,version,status,source,url,excerpt,context,license:{approved:true,startsAt:license.startsAt,expiresAt:license.expiresAt}}))
  const ids = new Set<string>()
  const topics:Topic[] = []
  for (const {approved,poll,evidence:sources,statements,quiz,related} of bundle.topics) {
    if (ids.has(poll.id)) throw Error('同一議題只能提供一個現行版本。')
    ids.add(poll.id)
    if (approved !== true || poll.status !== 'published' || !Number.isSafeInteger(poll.version) || poll.version < 1 ||
        !(poll.opensAt <= now && poll.publishedAt <= now && now < poll.closesAt)) continue
    const evidence = Array.isArray(sources) ? sources.filter(item => item && usable(item)) : []
    if (!evidence.length) continue
    topics.push({
      poll:{...poll,activity24h:null}, evidence, statements,
      quiz:quiz.filter(q=>q.approved===true && q.disputed===false),
      related:related.filter(link=>link.verified===true),
    })
  }
  return {materials,topics}
}
export function content(file?:string) {
  if (!file) return {materials:[],topics:[]}
  return publish(JSON.parse(readFileSync(file,'utf8')),Date.now())
}
