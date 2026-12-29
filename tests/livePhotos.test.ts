import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { reportPhoto, withThumbnails } from '../server/livePhotos.ts'

const root = 'https://attach.setn.com/newsimages/'
const article = {
  id: 11,
  title: '議會開議',
  publishedAt: '2026-12-27T10:00:00Z',
  datePending: false,
  url: 'https://www.setn.com/News.aspx?NewsID=11',
}
const fetchedAt = '2026-12-27T11:00:00Z'
const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9)
function imageResponse(body: BodyInit = jpeg, type = 'image/jpeg') {
  return new Response(body, { headers: { 'Content-Type': type } })
}

function thumbnail(image: string, id = 'setn') {
  const reference = { fetchedAt, articles: [{ ...article, image }] }
  return withThumbnails(id, { reference }).reference?.articles[0].thumbnail
}

function register(name: string) {
  return thumbnail(root + name)!.split('/').at(-1)!
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('clones report groups, drops upstream image fields and issues only stable same-origin paths', () => {
  const image = root + 'report.jpg'
  const group = {
    fetchedAt,
    articles: [
      { ...article, image, thumbnail: 'https://other.example/pixel' },
      { ...article, image: 'file:///private/picture', thumbnail: 'data:image/png;base64,YQ==' },
      { ...article, thumbnail: '/media/report/fake' },
    ],
  }
  const input = { id: 'setn', reference: group, legislature: group, politics: group, lawmaker: group }
  const original = structuredClone(input)
  const output = withThumbnails('setn', input)
  expect(input).toEqual(original)
  const path = output.reference?.articles[0].thumbnail
  expect(path).toMatch(/^\/media\/report\/[a-f0-9]{64}$/)
  for (const key of ['reference', 'legislature', 'politics', 'lawmaker'] as const) {
    expect(output[key]).toStrictEqual({ fetchedAt, articles: [{ ...article, thumbnail: path }, article, article] })
  }
  expect(withThumbnails('setn', { reference: null })).toStrictEqual({ reference: null })
  expect(thumbnail(image)).toBe(path)
  expect(thumbnail(root + 'different.jpg')).not.toBe(path)
})

it('accepts every reviewed publisher directory from the offline photo builder', () => {
  const script = readFileSync(new URL('../server/reportPhotos.py', import.meta.url), 'utf8')
  const entries = [...script.matchAll(/^    "(\w+)": \((.*)\),$/gm)]
  expect(entries.length).toBe(57)
  for (const [, id, values] of entries) {
    for (const [, prefix] of values.matchAll(/"([^"]+)"/g)) {
      expect(thumbnail('https://' + prefix + 'photo.jpg', id)).toMatch(/^\/media\/report\/[a-f0-9]{64}$/)
    }
  }
})

it('rejects foreign publishers, unrelated CDN paths, nested URL changes and traversal', () => {
  for (const url of [
    'http://attach.setn.com/newsimages/a.jpg',
    'https://attach.setn.com.example.org/newsimages/a.jpg',
    'https://user:secret@attach.setn.com/newsimages/a.jpg',
    'https://attach.setn.com:8443/newsimages/a.jpg',
    'https://attach.setn.com/other/a.jpg',
    'https://127.0.0.1/newsimages/a.jpg',
    'data:image/png;base64,YQ==',
    root + '../a.jpg',
    root + '%2e%2e%2fa.jpg',
    root + '%252e%252e/a.jpg',
    root + '..\\a.jpg',
    root + 'a%5cb.jpg',
    root + 'a.jpg#fragment',
    root + 'a\nb.jpg',
    root + 'a'.repeat(4096),
  ]) expect(thumbnail(url)).toBeUndefined()
  expect(thumbnail(root + 'other.jpg', 'udn')).toBeUndefined()
  expect(thumbnail(root + 'unknown.jpg', '__proto__')).toBeUndefined()
  expect(thumbnail('https://storage.googleapis.com/other/uploads/a.jpg', 'musou')).toBeUndefined()
  const gateway = 'https://pgw.udn.com.tw/gw/photo.php?u=https://uc.udn.com.tw/photo/'
  expect(thumbnail(gateway + 'a.jpg&w=640', 'udn')).toBeDefined()
  expect(thumbnail(gateway + 'a.jpg&u=other', 'udn')).toBeUndefined()
  expect(thumbnail(gateway + '../a.jpg', 'udn')).toBeUndefined()
})

it('resolves only recent registered hashes and never forwards credentials or follows redirects', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async (_url: string, _options: RequestInit) => imageResponse())
  vi.stubGlobal('fetch', request)
  const hash = register('recent.jpg')
  for (const id of [root + 'recent.jpg', '0'.repeat(64), hash + '?url=other', hash.toUpperCase()]) {
    expect(await reportPhoto(id)).toBeUndefined()
  }
  expect(request).not.toHaveBeenCalled()
  vi.advanceTimersByTime(14 * 60_000)
  expect(await reportPhoto(hash)).toEqual({ data: Buffer.from(jpeg), type: 'image/jpeg' })
  const [url, options] = request.mock.calls[0]
  expect(url).toBe(root + 'recent.jpg')
  expect(options).toMatchObject({
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: expect.any(AbortSignal),
  })
  expect(new Headers(options.headers).has('cookie')).toBe(false)
  expect(new Headers(options.headers).has('referer')).toBe(false)
  vi.advanceTimersByTime(60_000)
  expect(await reportPhoto(hash)).toBeUndefined()
  expect(request).toHaveBeenCalledTimes(1)
})

it('requires matching raster signatures and normalizes known JPEG aliases', async () => {
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)
  const webp = new TextEncoder().encode('RIFF1234WEBPVP8 ')
  const request = vi.fn()
    .mockResolvedValueOnce(imageResponse(png, 'image/png; charset=binary'))
    .mockResolvedValueOnce(imageResponse(webp, 'image/webp'))
    .mockResolvedValueOnce(imageResponse(jpeg, 'jpg'))
    .mockResolvedValueOnce(imageResponse('<svg/>', 'image/png'))
    .mockResolvedValueOnce(imageResponse('RIFF1234WAVE', 'image/webp'))
    .mockResolvedValueOnce(imageResponse(png, 'image/jpeg'))
    .mockResolvedValueOnce(imageResponse(jpeg, 'text/html'))
    .mockResolvedValueOnce(Response.redirect('https://other.example/'))
    .mockRejectedValueOnce(new Error('timeout'))
  vi.stubGlobal('fetch', request)
  expect(await reportPhoto(register('ok.png'))).toEqual({ data: Buffer.from(png), type: 'image/png' })
  expect(await reportPhoto(register('ok.webp'))).toEqual({ data: Buffer.from(webp), type: 'image/webp' })
  expect((await reportPhoto(register('ok.jpg')))?.type).toBe('image/jpeg')
  for (const name of ['svg', 'wave', 'mismatch', 'html', 'redirect', 'timeout']) {
    expect(await reportPhoto(register(name))).toBeUndefined()
  }
  expect(request).toHaveBeenCalledTimes(9)
})

it('cancels oversized responses before reading or as soon as streamed bytes exceed the limit', async () => {
  const cancel = vi.fn()
  const body = () => new ReadableStream({
    start(controller) {
      controller.enqueue(jpeg)
      controller.enqueue(new Uint8Array(2 * 1024 * 1024))
    },
    cancel,
  })
  const tooLarge = imageResponse(body())
  tooLarge.headers.set('content-length', String(2 * 1024 * 1024 + 1))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(tooLarge).mockResolvedValueOnce(imageResponse(body())))
  expect(await reportPhoto(register('declared.jpg'))).toBeUndefined()
  expect(await reportPhoto(register('streamed.jpg'))).toBeUndefined()
  expect(cancel).toHaveBeenCalledTimes(2)
})

it('rejects inconsistent lengths and unexpected content encodings', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  for (const length of ['0', '1', '100', 'invalid']) {
    const response = imageResponse()
    response.headers.set('content-length', length)
    request.mockResolvedValueOnce(response)
    expect(await reportPhoto(register('length-' + length))).toBeUndefined()
  }
  const compressed = imageResponse()
  compressed.headers.set('content-encoding', 'gzip')
  request.mockResolvedValueOnce(compressed)
  expect(await reportPhoto(register('compressed'))).toBeUndefined()
})

it('shares downloads across readers and bounds both active and queued requests', async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const request = vi.fn(async () => {
    await gate
    return imageResponse()
  })
  vi.stubGlobal('fetch', request)
  const hashes = Array.from({ length: 12 }, (_, i) => register('batch-' + i))
  const results = hashes.map(reportPhoto)
  const duplicate = reportPhoto(hashes[0])
  const queuedDuplicate = reportPhoto(hashes[11])
  expect(request).toHaveBeenCalledTimes(4)
  const excess = reportPhoto(register('overflow'))
  release()
  expect(await excess).toBeUndefined()
  const photos = await Promise.all(results)
  expect(photos.every(Boolean)).toBe(true)
  expect(await duplicate).toBe(photos[0])
  expect(await queuedDuplicate).toBe(photos[11])
  expect(await reportPhoto(hashes[0])).toBe(photos[0])
  expect(request).toHaveBeenCalledTimes(12)
})

it('skips expired queued links and releases capacity after stalled downloads', async () => {
  vi.useFakeTimers()
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const request = vi.fn(async () => {
    await gate
    return imageResponse()
  })
  vi.stubGlobal('fetch', request)
  const results = Array.from({ length: 5 }, (_, i) => reportPhoto(register('stalled-' + i)))
  vi.advanceTimersByTime(15 * 60_000)
  release()
  expect((await Promise.all(results)).every((photo) => photo === undefined)).toBe(true)
  expect(request).toHaveBeenCalledTimes(4)
  expect(await reportPhoto(register('after-expiry'))).toBeDefined()
})

it('backs off after an upstream failure and refreshes positive responses', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async () => imageResponse()).mockRejectedValueOnce(Error('network'))
  vi.stubGlobal('fetch', request)
  const hash = register('retry')
  expect(await reportPhoto(hash)).toBeUndefined()
  expect(await reportPhoto(hash)).toBeUndefined()
  expect(request).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(30_000)
  expect(await reportPhoto(hash)).toBeDefined()
  expect(await reportPhoto(hash)).toBeDefined()
  expect(request).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(5 * 60_000)
  expect(await reportPhoto(hash)).toBeDefined()
  expect(request).toHaveBeenCalledTimes(3)
})

it('evicts cached bytes independently of the bounded link registry', async () => {
  const bytes = new Uint8Array(2 * 1024 * 1024)
  bytes.set(jpeg)
  const request = vi.fn(async () => {
    const response = imageResponse(bytes)
    response.headers.set('content-length', String(bytes.length))
    return response
  })
  vi.stubGlobal('fetch', request)
  const hashes = Array.from({ length: 9 }, (_, i) => register('large-' + i))
  for (const hash of hashes) expect(await reportPhoto(hash)).toBeDefined()
  expect(await reportPhoto(hashes[8])).toBeDefined()
  expect(request).toHaveBeenCalledTimes(9)
  expect(await reportPhoto(hashes[0])).toBeDefined()
  expect(request).toHaveBeenCalledTimes(10)
  for (let i = 0; i < 1024; i++) register('more-' + i)
  expect(await reportPhoto(hashes[0])).toBeUndefined()
  expect(request).toHaveBeenCalledTimes(10)
})
