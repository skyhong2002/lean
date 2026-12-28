// Local only. The offline file includes publisher assets and must not be published.
import { creditYahoo } from './playBylines.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { ALL_MEDIA } from '../src/catalog.ts'
import { references, type Bundle } from '../src/play/feeds.ts'
import type { directory } from './media.ts'
import { posterChannels as playChannels } from './playChannels.ts'

const origin = 'https://lean.comeout.tw'
async function read(path: string) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error(path + ' ' + response.status)
  return response
}
const [catalog, live]: ReturnType<typeof directory>[] = await Promise.all(
  ['/api/media/catalog', '/api/media'].map(async (path) => (await read(path)).json()),
)
if (!live.ranking) throw Error('缺少本期排行')
const { sites, month } = live.ranking
const ranked = sites.flatMap((site) => (site.tagId ? [site.tagId] : []))
const ids = [...new Set([...ranked, ...catalog.media.map((m) => m.id)])]
if (ids.length !== ALL_MEDIA.length || ALL_MEDIA.some((m) => !ids.includes(m.id)))
  throw Error('請核對完整目錄')
const bundle: Bundle = {
  month,
  ranked,
  rows: [],
  fetchedAt: new Date().toISOString(),
  channels: playChannels(ranked),
}
for (const id of ids) {
  const row = catalog.media.find((m) => m.id === id)
  if (!row?.version) throw Error('缺少圖示 ' + id)
  const [image, reference] = await Promise.all([
    read('/media/' + id + '.png?v=' + row.version),
    references(id).catch((error) => {
      console.warn(id, error.message)
      return null
    }),
    wait(1350), // Stay under the public article endpoint's 60 requests per minute.
  ])
  const [politics] = await Promise.all([
    references(id, '政治').catch((error) => {
      console.warn(id, error.message)
      return null
    }),
    wait(1350),
  ])
  const [legislature] = await Promise.all([
    references(id, '立院').catch((error) => {
      console.warn(id, error.message)
      return null
    }),
    wait(1350),
  ])
  let lawmaker = null
  if (!legislature?.articles.length) {
    lawmaker = await references(id, '立委').catch((error) => {
      console.warn(id, error.message)
      return null
    })
    await wait(1350)
  }
  if (id === 'yahoo') await creditYahoo(legislature)
  const bytes = Buffer.from(await image.arrayBuffer())
  if (bytes.length > 262144 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    throw Error(id)
  bundle.rows.push({
    id,
    name: row.name,
    icon: 'data:image/png;base64,' + bytes.toString('base64'),
    reference,
    politics,
    legislature,
    lawmaker,
  })
  console.log(id, bytes.length, reference?.articles.length)
}
await mkdir('private', { recursive: true })
await writeFile('private/play-data.json', JSON.stringify(bundle))
