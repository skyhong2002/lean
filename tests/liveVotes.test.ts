import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../server/app.ts'
import { community, scaleCommunity, tierCommunity } from '../server/community.ts'
import { liveVotes } from '../server/liveVotes.ts'
import { LIVE_POLICY, type LiveKind } from '../src/liveContract.ts'
import { observationPeriod } from '../src/model.ts'

// Exercise Lean's real OAuth cookie/session flow. Provider verification is
// covered independently by google.test.ts and never contacts Google here.
vi.mock('../server/google.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/google.ts')>()),
  finishGoogle: async (_config: unknown, sub: string) => ({ sub, name: '讀者' }),
}))

const origin = 'https://lean.example'
const google = { origin, clientId: 'test', clientSecret: 'local' }
const key = randomBytes(32)
const http = fetch
const day = 86_400_000
const start = Date.parse('2026-12-20T10:12:00+08:00')
const submit = { policy: LIVE_POLICY, consent: true, revision: 0, answers: { musou: 0 } }
const catalog = () =>
  Response.json({
    generatedAt: new Date().toISOString(),
    totals: { last24h: 5, publishingMedia24h: 2 },
    media: [
      { media: 'musou', title: '沃草', last24h: 4 },
      { media: 'cna', title: '中央社', last24h: 1 },
    ],
  })
type Session = { cookie: string; id: string }
let database: string
let base: string
let upstream: ReturnType<typeof vi.fn<() => Promise<Response>>>
let app: ReturnType<typeof createApp>

async function serve(active = true) {
  app = createApp({
    key,
    origin,
    database,
    google,
    community: true,
    scale: active,
    tiers: active,
    mediaOrigin: 'https://tag.example',
  })
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const address = app.server.address()
  if (!address || typeof address === 'string') throw Error()
  base = 'http://127.0.0.1:' + address.port
}

beforeEach(async () => {
  const folder = mkdtempSync(join(tmpdir(), 'lean-live-'))
  database = join(folder, 'test.sqlite')
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(start)
  upstream = vi.fn(async () => catalog())
  vi.stubGlobal('fetch', upstream)
  await serve()
  return async () => {
    await app.close()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    rmSync(folder, { recursive: true, force: true })
  }
})

async function login(sub = 'reader'): Promise<Session> {
  const start = await http(base + '/auth/google', { redirect: 'manual' })
  const state = new URL(start.headers.get('location')!).searchParams.get('state')
  const response = await http(base + '/auth/google/callback?state=' + state + '&code=' + sub, {
    redirect: 'manual',
    headers: { cookie: start.headers.get('set-cookie')!.split(';')[0] },
  })
  expect(response.headers.get('location')).toBe('/previous/#/history')
  const cookie = response.headers.getSetCookie()[1].split(';')[0]
  const { user } = await (await http(base + '/api/me', { headers: { cookie } })).json()
  expect(user.provider).toBe('google')
  return { cookie, id: user.id }
}

function request(path: string, session?: Session, data?: object | 'DELETE', extra?: Record<string, string>) {
  return http(base + '/api/' + path, {
    method: data === undefined ? 'GET' : data === 'DELETE' ? 'DELETE' : 'POST',
    headers: {
      ...(session && { cookie: session.cookie, 'x-lean-user': session.id }),
      ...(data && { origin, 'content-type': 'application/json' }),
      ...extra,
    },
    body: data === 'DELETE' ? undefined : JSON.stringify(data),
  })
}
const result = async (...args: Parameters<typeof request>) => {
  const response = await request(...args)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toContain('no-store')
  return response.json()
}
const scale = 'live/scale/mine'
const tiers = 'live/tiers/mine'
const withdraw = (path: string, user: Session, rev: number) =>
  result(path, user, 'DELETE', { 'x-lean-revision': String(rev) })

it('only accepts the current Google account, matching origin and explicit current policy', async () => {
  const first = await login()
  const second = await login('other')
  const registered = await request('register', undefined, {
    username: 'password',
    name: '測試',
    password: 'local-only-pass',
  })
  const password = {
    cookie: registered.headers.get('set-cookie')!.split(';')[0],
    id: (await registered.json()).user.id,
  }
  for (const path of [scale, tiers]) {
    for (const data of [undefined, submit, 'DELETE'] as const) {
      expect((await request(path, undefined, data)).status).toBe(401)
      expect((await request(path, password, data)).status).toBe(403)
      expect((await request(path, first, data, { 'x-lean-user': second.id })).status).toBe(401)
      expect((await request(path, first, data, { 'x-lean-user': '' })).status).toBe(401)
      expect((await request(path, first, data, { origin: 'https://other.example' })).status).toBe(403)
    }
    expect((await request(path, first, 'DELETE')).status).toBe(400)
    expect((await request(path, first, submit, { origin: '' })).status).toBe(403)
    for (const patch of [
      { consent: 'true' },
      { consent: false },
      { policy: undefined },
      { policy: 'scale-v1' },
      { channel: 'google' },
      { revision: null },
      { revision: 1.5 },
      { revision: -1 },
      { answers: null },
      { answers: {} },
      { answers: [] },
      { answers: { missing: 3 } },
      { answers: { cna: 'skip' } },
      { answers: { cna: -1 } },
      { answers: { cna: 5 } },
      { answers: { cna: 0.1 } },
      { answers: { cna: '1' } },
      { answers: { cna: null } },
      { answers: { cna: ['blue'] } },
    ])
      expect((await request(path, first, { ...submit, ...patch })).status).toBe(400)
  }
  expect(upstream).not.toHaveBeenCalled()
  expect((await request('live/scale', first, submit)).status).toBe(405)
  expect((await request('live/tiers', first, 'DELETE')).status).toBe(405)
  expect((await request('account/delete', first, 'DELETE')).status).toBe(405)
  expect(await result('live/scale')).toEqual({ active: true, rows: [] })
})

it('shows one vote immediately, merges per outlet, isolates accounts and games, and reflects deletions', async () => {
  const first = await login()
  const device = await login()
  const second = await login('other')
  expect(device.id).toBe(first.id)
  expect(await result(scale, first)).toEqual({ active: true, answers: {}, revision: 0 })
  const saved = await result(scale, first, submit)
  const rev = saved.revision
  expect(rev).toBeGreaterThan(0)
  expect(saved).toEqual({ active: true, answers: { musou: 0 }, revision: rev })
  const firstRow = { mediaId: 'musou', counts: [1, 0, 0, 0, 0] }
  expect(await result('live/scale')).toEqual({ active: true, rows: [firstRow] })
  expect(await result('live/tiers')).toEqual({ active: true, rows: [] })
  expect(await result(scale, second)).toEqual({ active: true, answers: {}, revision: 0 })
  expect((await request(scale, device, submit)).status).toBe(409)
  expect(await result(scale, device, { ...submit, revision: rev, answers: { cna: 4 } })).toEqual({
    active: true,
    answers: { musou: 0, cna: 4 },
    revision: rev + 1,
  })
  expect(await result(scale, first, { ...submit, revision: rev + 1, answers: { musou: 2 } })).toEqual({
    active: true,
    answers: { musou: 2, cna: 4 },
    revision: rev + 2,
  })
  await result(scale, second, submit)
  await result(tiers, first, submit)
  expect(await result('live/scale', first)).toEqual({
    active: true,
    rows: [
      { mediaId: 'cna', counts: [0, 0, 0, 0, 1] },
      { mediaId: 'musou', counts: [1, 0, 1, 0, 0] },
    ],
  })
  expect((await request(scale, device, 'DELETE', { 'x-lean-revision': String(rev) })).status).toBe(409)
  expect(await withdraw(scale, device, rev + 2)).toEqual({ active: true, answers: {}, revision: rev + 3 })
  expect((await request(scale, first, { ...submit, revision: rev + 2 })).status).toBe(409)
  expect(await result('live/scale')).toEqual({ active: true, rows: [firstRow] })
  expect(await result('live/tiers')).toEqual({ active: true, rows: [firstRow] })
  await result('account/delete', first, { confirm: 'DELETE' })
  expect((await request(tiers, device)).status).toBe(401)
  expect(await result('live/tiers')).toEqual({ active: true, rows: [] })
  expect(await result('live/scale')).toEqual({ active: true, rows: [firstRow] })
})

it('preserves existing results and withdrawals while submissions are paused or the source is down', async () => {
  const first = await login()
  expect((await request(scale, first, { ...submit, answers: { pts: 2 } })).status).toBe(400)
  const { revision: rev } = await result(scale, first, submit)
  const { revision: tierRev } = await result(tiers, first, submit)
  vi.setSystemTime(start + 6000)
  upstream.mockRejectedValue(Error('offline'))
  expect((await request(scale, first, { ...submit, revision: rev })).status).toBe(503)
  expect(await withdraw(scale, first, rev)).toEqual({ active: true, answers: {}, revision: rev + 1 })
  await app.close()
  await serve(false)
  expect(await result('live/tiers')).toEqual({
    active: false,
    rows: [{ mediaId: 'musou', counts: [1, 0, 0, 0, 0] }],
  })
  expect((await request(tiers, first, { ...submit, revision: tierRev })).status).toBe(403)
  expect(await withdraw(tiers, first, tierRev)).toEqual({ active: false, answers: {}, revision: tierRev + 1 })
  expect(await result('live/tiers')).toEqual({ active: false, rows: [] })
  expect(upstream).toHaveBeenCalledTimes(2)
})

it('keeps withdrawal available when submissions are rate limited', async () => {
  const first = await login()
  const { revision: rev } = await result(scale, first, submit)
  for (let i = 0; i < 59; i++)
    expect((await request(scale, first, { ...submit, consent: false })).status).toBe(400)
  expect((await request(scale, first, { ...submit, revision: rev })).status).toBe(429)
  expect(await withdraw(scale, first, rev)).toEqual({ active: true, answers: {}, revision: rev + 1 })
})

it.each(['logout', 'withdraw'])(
  'rejects stale submissions after concurrent %s during catalog lookup',
  async (action) => {
    const first = await login()
    const { revision: rev } = await result(scale, first, submit)
    vi.setSystemTime(start + 6000)
    let release!: (response: Response) => void
    upstream.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    const pending = request(scale, first, { ...submit, answers: { musou: 1 }, revision: rev })
    await vi.waitFor(() => expect(upstream).toHaveBeenCalledTimes(2))
    try {
      if (action === 'logout') await result('logout', first, {})
      else await withdraw(scale, first, rev)
    } finally {
      release(catalog())
    }
    expect((await pending).status).toBe(action === 'logout' ? 401 : 409)
    expect(await result('live/scale')).toEqual({
      active: true,
      rows: action === 'logout' ? [{ mediaId: 'musou', counts: [1, 0, 0, 0, 0] }] : [],
    })
  },
)

it('encrypts submissions and expires each outlet 90 days after its own update, including cached totals', async () => {
  const first = await login()
  const { revision: rev } = await result(scale, first, submit)
  vi.setSystemTime(start + day)
  await result(scale, first, { ...submit, revision: rev, answers: { cna: 1, musou: 0 } })
  const db = new DatabaseSync(database)
  try {
    const row = db.prepare('SELECT * FROM live_votes').get()!
    expect(row.policy).toBe(LIVE_POLICY)
    expect(Buffer.from(row.payload as Uint8Array).toString()).not.toContain('musou')
    const live = liveVotes(db, key, { scale: true, tiers: true })
    vi.setSystemTime(start + 90 * day - 1)
    expect((await result('live/scale')).rows).toHaveLength(2)
    vi.setSystemTime(start + 90 * day)
    expect((await result('live/scale')).rows).toEqual([{ mediaId: 'cna', counts: [0, 1, 0, 0, 0] }])
    live.cleanup()
    const refreshed = await login()
    expect(await result(scale, refreshed)).toEqual({ active: true, answers: { cna: 1 }, revision: rev + 1 })
    vi.setSystemTime(start + 91 * day)
    expect((await result('live/scale')).rows).toEqual([])
    live.cleanup()
    expect(db.prepare('SELECT * FROM live_votes').all()).toEqual([])
  } finally {
    db.close()
  }
})

it.each(['scale', 'tiers', 'community'] as const)(
  'keeps legacy %s receipts separate and withdrawable without a catalog lookup',
  async (scope: LiveKind | 'community') => {
    const db = new DatabaseSync(database)
    const version = scope === 'community' ? 'media-v1' : scope + '-v1'
    const period = observationPeriod()
    const receipt = randomBytes(32).toString('hex')
    const token = { period, version, receipt }
    const ballot = {
      action: 'submit',
      ...token,
      revision: 0,
      consent: true,
      ...(scope === 'community'
        ? { channel: 'direct', answers: { musou: ['blue'] } }
        : { answers: { musou: 0 } }),
    }
    try {
      const legacy = { scale: scaleCommunity, tiers: tierCommunity, community }[scope](db, key, true)
      legacy.write(ballot)
    } finally {
      db.close()
    }
    const path = scope + '?' + new URLSearchParams({ period })
    const status = () => result(path, undefined, undefined, { 'x-lean-receipt': receipt })
    expect(await status()).toEqual({
      active: false,
      current: { revision: 1, ...(scope === 'community' && { channel: 'direct' }) },
      paused: false,
      windows: [],
      reports: [],
      ...(scope !== 'community' && { period, view: null }),
    })
    expect((await request(path, undefined, { ...ballot, revision: 1 })).status).toBe(403)
    expect(
      (await request(path, undefined, { ...ballot, receipt: randomBytes(32).toString('hex') })).status,
    ).toBe(403)
    expect(await result('live/scale')).toEqual({ active: true, rows: [] })
    expect(await result('live/tiers')).toEqual({ active: true, rows: [] })
    const withdraw = { action: 'withdraw', ...token, revision: 1 }
    expect(await result(path, undefined, withdraw)).toEqual({ ok: true, revision: 2 })
    expect(await result(path, undefined, withdraw)).toEqual({ ok: true, revision: 2 })
    expect(await status()).toMatchObject({ current: null, withdrawn: true })
    expect(upstream).not.toHaveBeenCalled()
  },
)

it('rejects a previous vote’s revision after expiry, cleanup and a fresh submission', async () => {
  const old = await result(scale, await login(), submit)
  vi.setSystemTime(start + 90 * day)
  await app.close()
  await serve()
  const user = await login()
  const current = await result(scale, user, { ...submit, answers: { cna: 1 } })
  expect((await request(scale, user, 'DELETE', { 'x-lean-revision': String(old.revision) })).status).toBe(409)
  expect((await request(scale, user, { ...submit, revision: old.revision })).status).toBe(409)
  expect(await result(scale, user)).toEqual(current)
})

it('does not extend retention or fabricate a record when withdrawing', async () => {
  const user = await login()
  await withdraw(scale, user, 0)
  const db = new DatabaseSync(database)
  try {
    const record = db.prepare('SELECT payload,next_expiry FROM live_votes')
    expect(record.get()).toBeUndefined()
    const { revision } = await result(scale, user, submit)
    vi.setSystemTime(start + day * 89)
    const again = await login()
    await withdraw(scale, again, revision)
    expect(record.get()).toEqual({ payload: null, next_expiry: start + day * 90 })
    vi.setSystemTime(start + day * 90)
    liveVotes(db, key, { scale: true, tiers: true }).cleanup()
    expect(record.get()).toBeUndefined()
  } finally {
    db.close()
  }
})

it('keeps one private card per account and game, separate from history and public consent', async () => {
  const first = await login()
  const other = await login('another')
  const path = 'cards/scale'
  const draft = { answers: { musou: 0, cna: 4 } }
  for (const body of [undefined, draft, 'DELETE'] as const) {
    expect((await request(path, undefined, body)).status).toBe(401)
    expect((await request(path, first, body, { 'x-lean-user': other.id })).status).toBe(401)
    expect((await request(path, first, body, { origin: 'https://other.example' })).status).toBe(403)
  }
  for (const invalid of [{}, { answers: {} }, { answers: { cna: 'skip' } }, { answers: { cna: 5 } },
    { answers: { missing: 2 } }, { ...draft, signature: 'hidden' }, submit])
    expect((await request(path, first, invalid)).status).toBe(400)
  const initial = await result(path, first, draft)
  expect(initial.card.answers).toEqual(draft.answers)
  expect(await result(path, await login())).toEqual(initial)
  expect(await result(path, other)).toEqual({ card: null })
  expect(await result('cards/tiers', first)).toEqual({ card: null })
  expect(await result('history', first)).toEqual({ rows: [] })
  expect(await result(path, first, { answers: { cna: 4, musou: 0 } })).toEqual(initial)
  const updated = await result(path, first, { answers: { cna: 1 } })
  expect(updated.card.answers).toEqual({ cna: 1 })
  expect((await request(path, first, 'DELETE', { 'x-lean-revision': initial.card.version })).status).toBe(409)
  expect(await result(path, first)).toEqual(updated)
  expect((await result('live/scale')).rows).toEqual([])
  await result(scale, first, submit)
  await result(path, first, 'DELETE', { 'x-lean-revision': updated.card.version })
  expect(await result(path, first)).toEqual({ card: null })
  expect((await result(scale, first)).answers).toEqual(submit.answers)
})

it('accepts private cards from a password account, encrypts them and removes expired or deleted data', async () => {
  const response = await request('register', undefined, {
    username: 'reader', name: '測試', password: 'local-only-pass',
  })
  const owner = { cookie: response.headers.get('set-cookie')!.split(';')[0], id: (await response.json()).user.id }
  const path = 'cards/tiers'
  const draft = { answers: { musou: 0 } }
  const initial = await result(path, owner, draft)
  expect(initial.card.answers).toEqual(draft.answers)
  expect((await result('live/tiers')).rows).toEqual([])
  const db = new DatabaseSync(database)
  try {
    const stored = () => db.prepare('SELECT payload FROM private_cards WHERE user_id=?').get(owner.id)
    expect(Buffer.from(stored()!.payload as Uint8Array).includes('musou')).toBe(false)
    vi.setSystemTime(start + 89 * day)
    expect(await result(path, await login('new-account'))).toEqual({ card: null })
    await app.close()
    vi.setSystemTime(start + 90 * day)
    await serve()
    expect(stored()).toBeUndefined()
    const loginResponse = await request('login', undefined, { username: 'reader', password: 'local-only-pass' })
    owner.cookie = loginResponse.headers.get('set-cookie')!.split(';')[0]
    expect(await result(path, owner)).toEqual({ card: null })
    await result(path, owner, draft)
    await result('account/delete', owner, { confirm: 'DELETE' })
    expect(stored()).toBeUndefined()
  } finally {
    db.close()
  }
})

it.each(['scale', 'tiers'] as const)('counts a Google %s card immediately, once per outlet', async (kind) => {
  const user = await login()
  const path = 'cards/' + kind
  const mine = 'live/' + kind + '/mine'
  const generate = (answers: Record<string, number>) => result(path, user, { answers, publish: LIVE_POLICY })
  const first = await generate({ musou: 0 })
  expect(first.publication).toBe('included')
  expect(first.card.answers).toEqual({ musou: 0 })
  expect(await result('live/' + kind)).toEqual({
    active: true, rows: [{ mediaId: 'musou', counts: [1, 0, 0, 0, 0] }],
  })
  const initial = await result(mine, user)
  vi.setSystemTime(start + day)
  expect(await generate({ musou: 0 })).toEqual(first)
  expect(await result(mine, user)).toEqual(initial)
  await generate({ musou: 0, cna: 2 })
  const subset = await generate({ cna: 4 })
  expect(subset.card.answers).toEqual({ cna: 4 })
  expect((await result(mine, user)).answers).toEqual({ musou: 0, cna: 4 })
  expect((await result('live/' + kind)).rows).toEqual([
    { mediaId: 'cna', counts: [0, 0, 0, 0, 1] },
    { mediaId: 'musou', counts: [1, 0, 0, 0, 0] },
  ])
  expect((await result(kind === 'scale' ? 'live/tiers' : 'live/scale')).rows).toEqual([])
  vi.setSystemTime(start + 90 * day)
  expect((await result('live/' + kind)).rows).toEqual([{ mediaId: 'cna', counts: [0, 0, 0, 0, 1] }])
  const again = await login()
  await withdraw(mine, again, (await result(mine, again)).revision)
  expect(await result(path, again)).toEqual({ card: subset.card })
  expect((await result('live/' + kind)).rows).toEqual([])
})

it('does not let a different account, origin, provider or policy auto-publish a card', async () => {
  const user = await login()
  const path = 'cards/scale'
  const card = { answers: { musou: 1 }, publish: LIVE_POLICY }
  const registered = await request('register', undefined, {
    username: 'password', name: '測試', password: 'local-only-pass',
  })
  const password = {
    cookie: registered.headers.get('set-cookie')!.split(';')[0],
    id: (await registered.json()).user.id,
  }
  expect((await request(path, undefined, card)).status).toBe(401)
  expect((await request(path, user, card, { 'x-lean-user': password.id })).status).toBe(401)
  expect((await request(path, user, card, { origin: 'https://other.example' })).status).toBe(403)
  expect((await request(path, password, card)).status).toBe(403)
  for (const patch of [{ publish: true }, { publish: 'old' }, { consent: true }, { answers: { cna: 'skip' } }])
    expect((await request(path, user, { ...card, ...patch })).status).toBe(400)
  expect(await result(path, user)).toEqual({ card: null })
  expect(await result(path, password)).toEqual({ card: null })
  expect((await result('live/scale')).rows).toEqual([])
  expect(upstream).not.toHaveBeenCalled()
})

it('saves without claiming a live update when paused, offline or missing a current outlet', async () => {
  const user = await login()
  const path = 'cards/scale'
  const card = { answers: { musou: 1 }, publish: LIVE_POLICY }
  await app.close()
  await serve(false)
  const saved = await result(path, user, card)
  expect(saved.publication).toBe('paused')
  expect(saved.card.answers).toEqual(card.answers)
  expect(upstream).not.toHaveBeenCalled()
  await app.close()
  await serve()
  upstream.mockRejectedValueOnce(Error('offline'))
  expect(await result(path, user, card)).toEqual({ card: saved.card, publication: 'failed' })
  vi.setSystemTime(start + 6000)
  const outdated = await result(path, user, { ...card, answers: { musou: 1, pts: 3 } })
  expect(outdated.publication).toBe('failed')
  expect((await result('live/scale')).rows).toEqual([])
  expect((await result(path, user, card)).publication).toBe('included')
  expect((await result(scale, user)).answers).toEqual(card.answers)
})

it.each(['logout', 'withdraw', 'replace'])('does not publish a stale card during concurrent %s', async (action) => {
  const user = await login()
  const { revision } = await result(scale, user, submit)
  vi.setSystemTime(start + 6000)
  let release!: (response: Response) => void
  upstream.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
  const pending = request('cards/scale', user, { answers: { musou: 3 }, publish: LIVE_POLICY })
  await vi.waitFor(() => expect(upstream).toHaveBeenCalledTimes(2))
  try {
    if (action === 'logout') await result('logout', user, {})
    else if (action === 'replace') await result('cards/scale', user, { answers: { cna: 0 } })
    else await withdraw(scale, user, revision)
  } finally {
    release(catalog())
  }
  expect((await pending).status).toBe(action === 'logout' ? 401 : 409)
  expect((await result('live/scale')).rows).toEqual(
    action === 'withdraw' ? [] : [{ mediaId: 'musou', counts: [1, 0, 0, 0, 0] }],
  )
})
