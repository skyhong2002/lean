import { afterEach, expect, it, vi } from 'vitest'
import type { Bundle } from '../src/play/feeds.ts'
import { liveReports, searchReports } from '../src/play/liveReports.ts'

const row = (): Bundle['rows'][number] => ({
  id: 'cna',
  name: '中央社',
  icon: '',
  politics: null,
  reference: null,
})
const empty = { articles: [], fetchedAt: new Date().toISOString() }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('skips fast swipes but opens a requested report immediately, once per outlet', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ politics: empty }))
  vi.stubGlobal('fetch', fetch)
  const source = liveReports(row())
  const leave = source.preview(vi.fn())
  vi.advanceTimersByTime(350)
  leave()
  vi.advanceTimersByTime(1000)
  expect(fetch).not.toHaveBeenCalled()
  const update = vi.fn()
  const stop = source.preview(update)
  const close = source.subscribe(vi.fn())
  expect(fetch).toHaveBeenCalledTimes(1)
  await source.reload()
  vi.advanceTimersByTime(1000)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(update).toHaveBeenCalledTimes(2)
  stop()
  close()
})

it('loads the shared thumbnail once for a card that stays on screen', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ politics: empty }))
  vi.stubGlobal('fetch', fetch)
  const source = liveReports(row())
  const leave = source.preview(vi.fn())
  const other = source.preview(vi.fn())
  leave()
  vi.advanceTimersByTime(600)
  expect(fetch).toHaveBeenCalledTimes(1)
  await source.reload()
  expect(source.status()).toBe('ready')
  other()
})

it('shares a request across views and rechecks a loaded group after five minutes', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ politics: empty }))
    .mockResolvedValueOnce(Response.json({}))
  vi.stubGlobal('fetch', fetch)
  const outlet = row()
  const source = liveReports(outlet)
  const close = source.subscribe(vi.fn())
  const sheet = liveReports(outlet)
  const unsubscribe = sheet.subscribe(vi.fn())
  expect(sheet.status()).toBe('loading')
  close()
  expect(await sheet.reload()).toBe(true)
  expect(outlet.politics).toEqual(empty)
  expect(source.status()).toBe('ready')
  expect(fetch).toHaveBeenCalledWith(
    '/api/play/reports?media=cna',
    expect.objectContaining({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }),
  )
  unsubscribe()
  vi.advanceTimersByTime(4 * 60_000)
  source.subscribe(vi.fn())()
  expect(fetch).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60_000)
  source.subscribe(vi.fn())()
  expect(fetch).toHaveBeenCalledTimes(2)
  await source.reload()
  expect(outlet.politics).toBeNull()
})

it('preserves prior reports after failure, allows retry, and only replaces report groups', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ name: '', icon: 'invalid', lawmaker: empty }))
    .mockResolvedValueOnce(Response.json({}))
  vi.stubGlobal('fetch', fetch)
  const outlet = { ...row(), politics: empty }
  const source = liveReports(outlet)
  expect(await source.reload()).toBe(false)
  expect(source.status()).toBe('error')
  expect(outlet.politics).toBe(empty)
  source.subscribe(vi.fn())()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(await source.reload()).toBe(true)
  expect(outlet).toMatchObject({ ...row(), lawmaker: empty })
  await source.reload()
  expect(outlet).toMatchObject({ ...row(), lawmaker: null })
})

it('keeps explicit searches independent of a pending default request, including a blank query', async () => {
  let release!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => {
    release = resolve
  })
  const fetch = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(Response.json({ reference: empty }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  const outlet = row()
  const loading = liveReports(outlet).reload()
  expect(await searchReports(outlet.id, '')).toEqual(empty)
  expect(fetch.mock.calls[1][0]).toBe('/api/play/reports?media=cna&q=')
  await expect(searchReports(outlet.id, '立院&議會')).rejects.toThrow('503')
  expect(fetch.mock.calls[2][0]).toBe('/api/play/reports?media=cna&q=' + encodeURIComponent('立院&議會'))
  expect(outlet).toEqual(row())
  release(Response.json({ legislature: empty }))
  await loading
  expect(outlet).toMatchObject({ ...row(), legislature: empty })
})
