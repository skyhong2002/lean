import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto'

export type GoogleConfig = { clientId: string; clientSecret: string; origin: string }
type GoogleFlow = { nonce: string; verifier: string }
type GoogleKey = JsonWebKey & { kid: string; alg: string; use: string }

function callback(config: GoogleConfig) {
  const url = new URL('/auth/google/callback', config.origin)
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((!local && url.protocol !== 'https:') || url.username || url.password) throw Error('Google 登入網址設定有誤')
  return url.href
}

export function beginGoogle(config: GoogleConfig) {
  const state = randomBytes(32).toString('base64url')
  const nonce = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callback(config),
    response_type: 'code',
    scope: 'openid profile',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString()
  return { url: url.href, state, nonce, verifier }
}

// Only Google's public signing keys may outlive a login request.
let cachedKeys: { keys: GoogleKey[]; until: number } | undefined

async function signingKey(kid: string, signal: AbortSignal) {
  const matches = (key: GoogleKey) => key.kid === kid && key.alg === 'RS256' && key.kty === 'RSA' && key.use === 'sig'
  const cached = cachedKeys && cachedKeys.until > Date.now() && cachedKeys.keys.find(matches)
  if (cached) return cached
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { redirect: 'error', signal })
  if (!response.ok) throw Error()
  const { keys } = await response.json() as { keys: GoogleKey[] }
  const key = keys.find(matches)
  if (!key) throw Error()
  const maxAge = /(?:^|,)\s*max-age=(\d+)/i.exec(response.headers.get('cache-control') ?? '')
  const seconds = Math.min(Number(maxAge?.[1] ?? 0), 3600) - Number(response.headers.get('age') ?? 0)
  if (seconds > 0) cachedKeys = { keys, until: Date.now() + seconds * 1000 }
  return key
}

function decode(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'))
}

// The caller checks and consumes the state bound to the browser before exchanging the code.
export async function finishGoogle(config: GoogleConfig, code: string, flow: GoogleFlow): Promise<{ sub: string; name: string }> {
  try {
    if (!code || code.length > 2048 || !flow.nonce || !flow.verifier) throw Error()
    const signal = AbortSignal.timeout(15_000)
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      signal,
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: callback(config),
        code_verifier: flow.verifier,
        code,
      }),
    })
    if (!response.ok) throw Error()
    const { id_token: token } = await response.json() as { id_token?: string }
    if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw Error()
    const [header, payload, signature] = token.split('.')
    const { alg, kid } = decode(header)
    if (alg !== 'RS256' || typeof kid !== 'string' || !kid) throw Error()
    const key = createPublicKey({ key: await signingKey(kid, signal), format: 'jwk' })
    if (!verify('RSA-SHA256', Buffer.from(header + '.' + payload), key, Buffer.from(signature, 'base64url'))) throw Error()

    const { iss, sub, aud, azp, nonce, exp, iat, nbf, name } = decode(payload)
    const now = Date.now() / 1000
    if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') throw Error()
    if (aud !== config.clientId || (azp !== undefined && azp !== config.clientId) || nonce !== flow.nonce) throw Error()
    if (typeof exp !== 'number' || !Number.isSafeInteger(exp) || exp <= now) throw Error()
    if (typeof iat !== 'number' || !Number.isSafeInteger(iat) || iat > now + 60 || iat >= exp) throw Error()
    if (nbf !== undefined && (typeof nbf !== 'number' || !Number.isSafeInteger(nbf) || nbf > now + 60 || nbf >= exp)) throw Error()
    if (typeof sub !== 'string' || !/^[!-~]{1,255}$/.test(sub)) throw Error()
    const display = typeof name === 'string' && !name.includes('@') ? name.trim() : ''
    return { sub, name: Array.from(display).slice(0, 64).join('') || '讀者' }
  } catch {
    // Avoid leaking a provider response, credentials or an ID token in error messages.
    throw Error('Google 登入驗證失敗')
  }
}
