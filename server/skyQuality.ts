import { readFile } from 'node:fs/promises'

const maxResponseBytes = 128 * 1024

function endpoint() {
  const base = URL.parse(process.env.LEAN_AI_BASE_URL ?? 'http://127.0.0.1:8317')
  const loopback = ['localhost', '127.0.0.1', '[::1]']
  if (
    !base ||
    (base.protocol !== 'https:' && !(base.protocol === 'http:' && loopback.includes(base.hostname))) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !/^\/(v1\/?)?$/.test(base.pathname)
  ) {
    throw Error('LEAN_AI_BASE_URL 須為 HTTPS 或本機 HTTP 的 gateway 根網址或 /v1。')
  }
  return base.origin + '/v1/chat/completions'
}

async function credential() {
  const path = process.env.LEAN_AI_KEY_FILE
  const raw = path ? await readFile(path, 'utf8').catch(() => '') : process.env.LEAN_AI_KEY
  const token = raw?.trim()
  if (!token || !/^[!-~]+$/.test(token)) throw Error('請確認 LEAN_AI_KEY_FILE 或 LEAN_AI_KEY。')
  return token
}

async function reply(response: Response, token: string): Promise<{ model: string; output: unknown }> {
  // Count decoded bytes even for compressed and chunked bodies.
  const reader = response.body!.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let body = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxResponseBytes) throw Error()
      body += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const { model, choices } = JSON.parse(body + decoder.decode())
  if (
    typeof model !== 'string' ||
    !/^[\w./:-]{1,128}$/.test(model) ||
    !Array.isArray(choices) ||
    choices.length !== 1
  )
    throw Error()
  const { message, finish_reason } = choices[0]
  if (finish_reason !== 'stop' || message?.refusal || typeof message?.content !== 'string') throw Error()
  const output: unknown = JSON.parse(message.content)
  if (JSON.stringify({ model, output }).includes(token)) throw Error()
  return { model, output }
}

// Bind one route for a complete comparison, including retries. Never accept a
// model, prompt or gateway URL from a reader request.
export function editorialGateway(model = process.env.LEAN_AI_MODEL ?? 'sky-quality') {
  if (model !== 'sky-quality' && model !== 'sky-fast')
    throw Error('LEAN_AI_MODEL 須為 sky-quality 或 sky-fast。')
  return (system: string, input: string, schema: Record<string, unknown>) =>
    request(model, system, input, schema)
}

// Keep the older notes-only tool pinned to its original route.
export const skyQuality = editorialGateway('sky-quality')

async function request(
  model: 'sky-quality' | 'sky-fast',
  system: string,
  input: string,
  schema: Record<string, unknown>,
) {
  const url = endpoint()
  const token = await credential()
  const signal = AbortSignal.timeout(90_000)
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        model,
        reasoning_effort: 'low',
        max_completion_tokens: 5000,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: input },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'lean_round', strict: true, schema } },
      }),
    })
  } catch {
    throw Error(signal.aborted ? 'AI gateway 逾時。' : '無法連線至 AI gateway。')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw Error('AI gateway 請求失敗（HTTP ' + response.status + '）。')
  }
  try {
    return await reply(response, token)
  } catch {
    throw Error(signal.aborted ? 'AI gateway 逾時。' : 'AI gateway 回覆格式錯誤、不完整或過大。')
  }
}
