// The reverse proxy mounts the dedicated socket directory read-only.
import { chmodSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { createReaderServer } from './readerApi.ts'

const socket = process.env.LEAN_SOCKET
const origin = process.env.LEAN_ORIGIN
if (!socket || !isAbsolute(socket) || !origin) throw Error('Missing LEAN_SOCKET or LEAN_ORIGIN')
process.umask(0o077)
const mediaSocket = join(dirname(socket), 'api.sock')
// Keep legacy status and withdrawal available without opening research submissions.
createReaderServer(origin, { mediaSocket }).listen({ path: socket }, () => chmodSync(socket, 0o666))
