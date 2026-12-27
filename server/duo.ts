import { readFileSync } from 'node:fs'
import { ALL_MEDIA } from '../src/catalog.ts'
import { createReaderServer } from './readerApi.ts'
import { videoReferences } from './duoMedia.ts'
import { duoStore } from './duoStore.ts'

const owner = process.env.OWNER
const origin = process.env.LAB_ORIGIN
if (!owner || !origin) throw Error('Missing preview owner or origin')

// Optional local branding and reference links. Never serve a source
// directory, unpublished reports, credentials or an arbitrary file path.
function directory() {
  const path = process.env.DUO_MEDIA
  if (!path) return []
  const input: { id: string; name: string; icon: string; channels?: unknown }[] = JSON.parse(readFileSync(path, 'utf8'))
  if (input.length !== ALL_MEDIA.length || !ALL_MEDIA.every((m) => input.some((r) => r.id === m.id)))
    throw Error('Expected the full catalog')
  return input.map(({ id, name, icon, channels }) => {
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 80 ||
      typeof icon !== 'string' ||
      icon.length > 360000 ||
      !/^data:image\/png;base64,iVBOR[a-zA-Z0-9+/]+=*$/.test(icon)
    )
      throw Error('Invalid catalog entry')
    return { id, name, icon, channels: videoReferences(channels) }
  })
}
const data = JSON.stringify(directory()).replaceAll('<', '\\u003c')
const html = readFileSync('private/duo/index.html', 'utf8').replace(
  '<div id="root">',
  () => '<script type="application/json" id="duo-media">' + data + '</script><div id="root">',
)
createReaderServer(origin, {
  owner,
  store: duoStore(),
  async assets(path, res) {
    if (path !== '/') {
      res.writeHead(404).end()
      return
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html)
  },
}).listen(Number(process.env.LAB_PORT ?? 19478), '127.0.0.1')
