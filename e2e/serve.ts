import { preview } from 'vite'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createApp } from '../server/app.ts'

const host = '127.0.0.1'
const test = createApp({community:true,origin:'http://127.0.0.1:4173',database:':memory:',key:randomBytes(32)})
test.server.listen(0,host)
await once(test.server,'listening')
const address = test.server.address()
if (!address || typeof address === 'string') throw Error()
const vite = await preview({
  configFile:false, preview:{host,port:4173,strictPort:true,
    proxy: { '^/(api|auth|media)/': 'http://' + host + ':' + address.port }},
})
process.once('SIGTERM',async () => { await vite.close(); await test.close() })
