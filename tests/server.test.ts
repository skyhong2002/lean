import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { beforeEach, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { observationPeriod } from '../src/model.ts'

const origin = 'http://127.0.0.1:4321'
const password = 'TestOnlyPass1234'
const ballot = { period: observationPeriod(), answers: { cna: ['blue'] } }
type Session = { cookie: string, id: string }
let base: string

beforeEach(async () => {
  const { server, close } = createApp({ database: ':memory:', origin, key: randomBytes(32) })
  const listener: Server = server.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const address = listener.address()
  if (!address || typeof address === 'string') throw new Error('Expected a TCP listener')
  base = 'http://127.0.0.1:' + address.port
  return async () => { await close() }
})

function request(path: string, session?: Session, body?: unknown, overrides?: Record<string, string>) {
  const headers = new Headers()
  if (session) {
    headers.set('Cookie', session.cookie)
    if (path !== '/me') headers.set('X-Lean-User', session.id)
  }
  if (body !== undefined) {
    headers.set('Origin', origin)
    headers.set('Content-Type', 'application/json')
  }
  for (const [key, value] of Object.entries(overrides ?? {})) headers.set(key, value)
  return fetch(base + '/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers, body: JSON.stringify(body), redirect: 'manual',
  })
}

async function ok(...args: Parameters<typeof request>) {
  const response = await request(...args)
  expect(response.status, args[0]).toBe(200)
  return response
}

async function rejected(...args: Parameters<typeof request>) {
  const response = await request(...args)
  expect(response.status, args[0]).toBeGreaterThanOrEqual(400)
  expect(response.status, args[0]).toBeLessThan(500)
  await response.text()
}

async function authenticate(path: '/register' | '/login', username = 'alice'): Promise<Session> {
  const credentials = { username, password }
  const response = await ok(path, undefined, path === '/register' ? { ...credentials, name: '讀者' } : credentials)
  const { user } = await response.json()
  expect(user).toMatchObject({ username, id: expect.any(String), provider: expect.any(String) })
  expect(user).not.toHaveProperty('password')
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('Missing session cookie')
  return { cookie, id: user.id }
}

async function me(session?: Session) {
  return (await ok('/me', session)).json()
}

async function history(session: Session) {
  const { rows } = await (await ok('/history', session)).json()
  return rows
}

it('keeps history and profile private until login', async () => {
  expect(await me()).toMatchObject({ user: null, google: expect.any(Boolean) })
  await rejected('/history')
  await rejected('/history', undefined, ballot)
  await rejected('/profile', undefined, { name: '訪客', theme: 'light' })
  await rejected('/account/delete', undefined, { confirm: 'DELETE' })
})

it('checks registration, login and request origin before changing account data', async () => {
  const registration = { username: 'alice', password, name: '讀者' }
  await rejected('/register', undefined, { ...registration, username: 'a!' })
  await rejected('/register', undefined, { ...registration, password: 'short' })
  const alice = await authenticate('/register')
  await rejected('/register', undefined, registration)
  await rejected('/login', undefined, { username: 'alice', password: 'WrongPassword1234' })
  const profile = { name: '新暱稱', theme: 'dark' }
  await rejected('/profile', alice, profile, { Origin: 'https://other.example' })
  await rejected('/profile', alice, { ...profile, theme: 'invalid' })
  expect((await me(alice)).user.name).toBe('讀者')
})

it('shares profile and history across devices and revokes the logged-out session', async () => {
  const first = await authenticate('/register')
  await ok('/profile', first, { name: '第二個暱稱', theme: 'dark' })
  await ok('/history', first, ballot)
  const second = await authenticate('/login')
  expect(second.id).toBe(first.id)
  expect(second.cookie).not.toBe(first.cookie)
  expect((await me(second)).user).toMatchObject({ name: '第二個暱稱', theme: 'dark' })
  const rows = await history(second)
  expect(rows).toEqual([expect.objectContaining({ ...ballot, id: expect.anything(), createdAt: expect.anything() })])
  await ok('/history/delete', second, { id: rows[0].id })
  expect(await history(first)).toEqual([])
  await ok('/logout', first, {})
  expect((await me(first)).user).toBeNull()
  await rejected('/history', first)
  expect((await me(second)).user.id).toBe(second.id)
})

it('separates accounts and rejects a stale tab using a different account cookie', async () => {
  const alice = await authenticate('/register')
  const bob = await authenticate('/register', 'bob')
  await ok('/history', alice, ballot)
  const rows = await history(alice)
  expect(await history(bob)).toEqual([])
  await rejected('/history/delete', bob, { id: rows[0].id })
  const stale = { cookie: bob.cookie, id: alice.id }
  await rejected('/history', stale)
  await rejected('/history', stale, ballot)
  expect(await history(alice)).toEqual(rows)
  expect(await history(bob)).toEqual([])
})

it('rejects malformed periods, media and answer combinations without writing rows', async () => {
  const alice = await authenticate('/register')
  await rejected('/history', alice, { ...ballot, period: 'invalid' })
  for (const answers of [{ unknown: ['blue'] }, { cna: ['invalid'] }, { cna: ['blue', 'unsure'] }]) {
    await rejected('/history', alice, { ...ballot, answers })
  }
  expect(await history(alice)).toEqual([])
})

it('requires explicit deletion and invalidates every session and the former login', async () => {
  const first = await authenticate('/register')
  const second = await authenticate('/login')
  await ok('/history', first, ballot)
  await rejected('/account/delete', first, { confirm: 'NO' })
  expect(await history(second)).toHaveLength(1)
  await ok('/account/delete', first, { confirm: 'DELETE' })
  for (const session of [first, second]) {
    expect((await me(session)).user).toBeNull()
    await rejected('/history', session)
  }
  await rejected('/login', undefined, { username: 'alice', password })
})

it('rejects a different answer key on restart', async () => {
  const {mkdtempSync, rmSync} = await import('node:fs')
  const {join} = await import('node:path')
  const {tmpdir} = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(),'lean-key-'))
  try {
    const database = join(dir,'test.sqlite')
    const key = randomBytes(32)
    await createApp({database,origin,key}).close()
    expect(() => createApp({database,origin,key:randomBytes(32)})).toThrow(/encryption key/)
    await createApp({database,origin,key}).close()
  } finally { rmSync(dir,{recursive:true,force:true}) }
})
