import { once } from 'node:events'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { beginGoogle, finishGoogle } from '../server/google.ts'

const config = { clientId: 'lean-test', clientSecret: 'test-secret', origin: 'https://lean.example' }
const callback = config.origin + '/auth/google/callback'
const flow = beginGoogle(config)
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const header = { alg: 'RS256', kid: 'local-test-key' }
const jwk = { ...publicKey.export({ format: 'jwk' }), ...header, use: 'sig' }
const now = Math.floor(Date.now() / 1000)
const claims = {
  iss: 'https://accounts.google.com', aud: config.clientId, azp: config.clientId,
  nonce: flow.nonce, sub: '123', exp: now + 3600, iat: now,
  name: ' 試用讀者 ', email: 'test@example.com', picture: 'https://example.com/image.png',
}

function signed(fields = {}, metadata = {}) {
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
  const input = encode({ ...header, ...metadata }) + '.' + encode({ ...claims, ...fields })
  return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')
}

function mockGoogle(token: string) {
  const requests = vi.fn(async (url: string, _init: RequestInit) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({ id_token: token, access_token: 'unused', refresh_token: 'unused' })
    }
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] })
    throw Error('Unexpected URL')
  })
  vi.stubGlobal('fetch', requests)
  return requests
}

afterEach(() => vi.unstubAllGlobals())

describe('Google 登入', () => {
  it('建立獨立的 state、nonce、PKCE，僅要求基本身分與個人資料', () => {
    const other = beginGoogle(config)
    expect(new Set([flow.state, flow.nonce, flow.verifier, other.state, other.nonce, other.verifier]).size).toBe(6)
    expect(flow.verifier).toMatch(/^[\w-]{43}$/)
    const url = new URL(flow.url)
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: config.clientId, redirect_uri: callback, response_type: 'code',
      scope: 'openid profile', state: flow.state, nonce: flow.nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
    })
    expect(flow.url).not.toContain(config.clientSecret)
    expect(flow.url).not.toContain(flow.verifier)
    expect(() => beginGoogle({ ...config, origin: 'http://lean.example' })).toThrow()
  })

  it('送出原始驗證碼與相同回呼，驗章後只回傳使用者代碼和名稱', async () => {
    const requests = mockGoogle(signed())
    expect(await finishGoogle(config, 'test-code', flow)).toEqual({ sub: '123', name: '試用讀者' })
    expect(requests).toHaveBeenCalledTimes(2)
    const init = requests.mock.calls[0][1]
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' })
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      code: 'test-code', code_verifier: flow.verifier, redirect_uri: callback,
      client_id: config.clientId, client_secret: config.clientSecret, grant_type: 'authorization_code',
    })
    expect(requests.mock.calls[1][1].redirect).toBe('error')
  })

  it.each([undefined, '  ', 'test@example.com'])('名稱缺漏或看似信箱時使用預設暱稱 (%s)', async name => {
    mockGoogle(signed({ name, iss: 'accounts.google.com', azp: undefined }))
    expect(await finishGoogle(config, 'test-code', flow)).toEqual({ sub: '123', name: '讀者' })
  })

  it.each([
    { iss: 'https://example.com' }, { nonce: 'other' }, { aud: 'other' }, { azp: 'other' },
    { exp: now - 1 }, { exp: undefined }, { iat: now + 300 }, { iat: undefined }, { nbf: now + 300 },
    { sub: ' ' }, { sub: 123 }, { sub: 'a'.repeat(256) },
  ])('拒絕簽章有效但身分宣告有誤的回應 %j', async fields => {
    mockGoogle(signed(fields))
    await expect(finishGoogle(config, 'test-code', flow)).rejects.toThrow('Google 登入驗證失敗')
  })

  it('拒絕格式錯誤、未知公鑰、非預期演算法或被改寫的簽章', async () => {
    const [head, body] = signed().split('.')
    const otherSignature = signed({ name: 'other' }).split('.')[2]
    for (const token of [
      'malformed', signed({}, { kid: 'unknown' }), signed({}, { alg: 'none' }), head + '.' + body + '.' + otherSignature,
    ]) {
      mockGoogle(token)
      await expect(finishGoogle(config, 'test-code', flow)).rejects.toThrow('Google 登入驗證失敗')
    }
  })

  it('換碼失敗時不將提供者回應或網路例外傳給呼叫端', async () => {
    const requests = vi.fn()
      .mockResolvedValueOnce(new Response('private details', { status: 400 }))
      .mockRejectedValueOnce(new Error('private details'))
    vi.stubGlobal('fetch', requests)
    for (let i = 0; i < 2; i++) {
      await expect(finishGoogle(config, 'test-code', flow)).rejects.toThrow(/^Google 登入驗證失敗$/)
    }
  })
})

it('回呼需同一個瀏覽器的短期 Cookie，成功只建立一次 Lean 工作階段', async () => {
  const { randomBytes } = await import('node:crypto')
  const { createApp } = await import('../server/app.ts')
  const { server,close } = createApp({ database: ':memory:', key: randomBytes(32), origin: config.origin, google: config })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error()
    const http = fetch
    const get = (path: string, cookie = '') => http('http://127.0.0.1:' + address.port + path, {
      redirect: 'manual', headers: { cookie },
    })
    const start = await get('/auth/google')
    const location = new URL(start.headers.get('location')!)
    const flowCookie = start.headers.get('set-cookie')!
    expect(flowCookie).toMatch(/^__Host-lean_oauth=.*HttpOnly.*SameSite=Lax.*Secure/)
    const callbackPath = '/auth/google/callback?code=test-code&state=' + location.searchParams.get('state')
    const requests = mockGoogle(signed({ nonce: location.searchParams.get('nonce') }))
    expect((await get(callbackPath)).headers.get('location')).toBe('/previous/#login-error')
    expect(requests).not.toHaveBeenCalled()
    const result = await get(callbackPath, flowCookie.split(';')[0])
    expect(result.headers.get('location')).toBe('/previous/#/history')
    const cookies = result.headers.getSetCookie()
    expect(cookies[0]).toContain('Max-Age=0')
    expect(cookies[1]).toMatch(/^__Host-lean_session=.*HttpOnly.*SameSite=Lax.*Secure/)
    const { user } = await (await get('/api/me', cookies[1].split(';')[0])).json()
    expect(user).toMatchObject({name:claims.name.trim(),provider:'google',username:null})
    expect(Object.keys(user).sort()).toEqual(['id','name','provider','theme','username'])
    const replay = await get(callbackPath,flowCookie.split(';')[0])
    expect(replay.headers.get('location')).toBe('/previous/#login-error')
    expect(requests.mock.calls.filter(([url]) => url.endsWith('/token'))).toHaveLength(1)
  } finally { await close() }
})
