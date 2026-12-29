import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { createApp } from './app.ts'

process.umask(0o077)
const env = process.env
const origin = env.LEAN_ORIGIN ?? 'http://127.0.0.1:5173'
const data = env.LEAN_DATA ?? 'private/local-server'
mkdirSync(data, {recursive:true,mode:0o700})
const database = join(data,'lean.sqlite')
const keyFile = env.LEAN_KEY_FILE ?? join(data,'answers.key')
if (!existsSync(keyFile) && !existsSync(database)) writeFileSync(keyFile, randomBytes(32), {flag:'wx',mode:0o600})
const key = readFileSync(keyFile)
const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
  ? { clientId:env.GOOGLE_CLIENT_ID, clientSecret:env.GOOGLE_CLIENT_SECRET, origin } : undefined
const {server, close} = createApp({origin, database, key, google, contentFile:env.LEAN_CONTENT_FILE,
  scale:env.LEAN_SCALE === '1', trafficFile:env.LEAN_TRAFFIC_FILE,
  referenceDir:env.LEAN_REFERENCE_DIR, localReferencePreview:env.LEAN_LOCAL_REFERENCE_PREVIEW === '1',
  community:env.LEAN_COMMUNITY === '1', tiers:env.LEAN_TIERS === '1', mediaOrigin:env.LEAN_MEDIA_ORIGIN})
const socket = env.LEAN_SOCKET
if (socket) {
  // Parent directory is only accessible to the service owner and the
  // reverse proxy container, which runs under a different uid.
  server.listen(socket, () => chmodSync(socket,0o666))
} else server.listen(Number(env.LEAN_PORT ?? 8787), '127.0.0.1')
process.once('SIGTERM', () => void close())
process.once('SIGINT', () => void close())
