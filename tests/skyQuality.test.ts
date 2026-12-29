import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { editorialGateway, skyQuality } from '../server/skyQuality.ts'

const schema = { type: 'object', additionalProperties: false, properties: {} }
const invoke = () => skyQuality('限定材料', '私人測試輸入', schema)
function response(content = '{}', reason = 'stop') {
  return Response.json({
    model: 'resolved/ai-model-1.0',
    choices: [{ finish_reason: reason, message: { role: 'assistant', content } }],
  })
}

beforeEach(() => {
  vi.stubEnv('LEAN_AI_BASE_URL', undefined)
  vi.stubEnv('LEAN_AI_MODEL', undefined)
  vi.stubEnv('LEAN_AI_KEY_FILE', undefined)
  vi.stubEnv('LEAN_AI_KEY', 'fake-lean-token')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response()),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('sky-quality gateway', () => {
  it('全文比較整批固定同一路由，未指定使用 sky-quality，拒絕其他模型', async () => {
    const standard = editorialGateway()
    vi.stubEnv('LEAN_AI_MODEL', 'sky-fast')
    const fast = editorialGateway()
    vi.stubEnv('LEAN_AI_MODEL', 'unknown')
    expect(() => editorialGateway()).toThrow('LEAN_AI_MODEL')
    expect(fetch).not.toHaveBeenCalled()
    for (const ask of [standard, fast, fast]) {
      await expect(ask('選材', '文字', schema)).resolves.toEqual({
        model: 'resolved/ai-model-1.0',
        output: {},
      })
    }
    expect(vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model)).toEqual([
      'sky-quality',
      'sky-fast',
      'sky-fast',
    ])
  })

  it('只指定 sky-quality，傳入嚴格 schema 與兩則訊息，保留實際回覆模型', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    try {
      await expect(invoke()).resolves.toEqual({ model: 'resolved/ai-model-1.0', output: {} })
      expect(timeout).toHaveBeenCalledWith(90_000)
    } finally {
      timeout.mockRestore()
    }
    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('http://127.0.0.1:8317/v1/chat/completions')
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      signal: expect.any(AbortSignal),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fake-lean-token' },
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'sky-quality',
      reasoning_effort: 'low',
      max_completion_tokens: 5000,
      messages: [
        { role: 'system', content: '限定材料' },
        { role: 'user', content: '私人測試輸入' },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'lean_round', strict: true, schema } },
    })
  })

  it('明確指定的 key 檔優先且可含結尾換行。讀取失敗不回退到其他金鑰', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'lean-gateway-'))
    const path = join(folder, 'test.key')
    vi.stubEnv('LEAN_AI_KEY_FILE', path)
    try {
      await expect(invoke()).rejects.toThrow('LEAN_AI_KEY_FILE')
      expect(fetch).not.toHaveBeenCalled()
      await writeFile(path, 'fake-file-key\n', { mode: 0o600 })
      await invoke()
      expect(vi.mocked(fetch).mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer fake-file-key' })
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })

  it.each(['https://ai.example/v1', 'http://localhost:8317/v1/', 'http://[::1]:8317/'])(
    '指定 gateway %s',
    async (base) => {
      vi.stubEnv('LEAN_AI_BASE_URL', base)
      await invoke()
      expect(fetch).toHaveBeenCalledWith(new URL(base).origin + '/v1/chat/completions', expect.anything())
    },
  )

  it.each([
    'http://ai.example/v1',
    'https://user:pass@ai.example/v1',
    'file:///v1',
    'invalid',
    'https://ai.example/path',
    'https://ai.example/v1?q=1',
    'https://ai.example/#x',
  ])('拒絕不符規則的網址 %s', async (base) => {
    vi.stubEnv('LEAN_AI_BASE_URL', base)
    await expect(invoke()).rejects.toThrow('LEAN_AI_BASE_URL')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([undefined, '  ', 'invalid\nkey'])('缺少合法金鑰時不呼叫 gateway', async (key) => {
    vi.stubEnv('LEAN_AI_KEY', key)
    await expect(invoke()).rejects.toThrow('LEAN_AI_KEY')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('不顯示錯誤本文、輸入或金鑰，也不重試', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('fake-lean-token 私人測試輸入', { status: 429 }))
    await expect(invoke()).rejects.toThrow(/^AI gateway 請求失敗（HTTP 429）。$/)
    expect(fetch).toHaveBeenCalledOnce()
    vi.mocked(fetch).mockRejectedValueOnce(Error('fake-lean-token'))
    await expect(invoke()).rejects.toThrow(/^無法連線至 AI gateway。$/)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('拒絕截斷、無法解析、帶有密鑰和超出容量的回覆', async () => {
    for (const res of [
      response('{}', 'length'),
      response('not json'),
      new Response('bad json'),
      response('{"finding":"fake-lean-token"}'),
      response(JSON.stringify({ text: '大'.repeat(48000) })),
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(res)
      await expect(invoke()).rejects.toThrow(/^AI gateway 回覆格式錯誤、不完整或過大。$/)
    }
  })
})
