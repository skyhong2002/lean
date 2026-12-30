// Serve only the archive bundle and a disposable local API. No production data or requests.
import { strict as assert } from 'node:assert'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium, expect } from '@playwright/test'
import { createApp } from '../server/app.ts'
import { realtime } from '../server/realtime.ts'
import { observationPeriod } from '../src/model.ts'

const html = await readFile(process.argv[2] ?? 'private/account/index.html')
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
const local = createServer().listen(0, '127.0.0.1')
await once(local, 'listening')
const address = local.address()
assert(address && typeof address !== 'string')
const origin = 'http://127.0.0.1:' + address.port
const app = createApp({ origin, key: randomBytes(32), database: ':memory:', community: true,
  google: { origin, clientId: 'local', clientSecret: 'unused' } })
local.on('request', (request, response) => {
  if (request.url?.startsWith('/api/') || request.url?.startsWith('/auth/')) return app.server.emit('request', request, response)
  response.writeHead(200, { 'Content-Type': 'text/html' })
  response.end(request.url === '/' ? '<title>Lean</title>' : html)
})

try {
  const page = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 640 } })
  page.setDefaultTimeout(5000)
  const requests: string[] = []
  const errors: string[] = []
  const readers = realtime()
  const queries: number[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async route => {
    const request = route.request()
    const { pathname, origin: host } = new URL(request.url())
    if (host !== origin || ['/api/media', '/api/news'].includes(pathname)) {
      errors.push(pathname)
      return route.abort()
    }
    if (pathname.startsWith('/api/')) requests.push(pathname)
    if ((pathname === '/api/community' || pathname.startsWith('/api/readers')) &&
        (await request.headerValue('cookie') || await request.headerValue('x-lean-user')))
      errors.push('Account identity sent with a withdrawal')
    if (pathname === '/api/readers/current') {
      queries.push(Date.now())
      const current = readers.current(request.headers()['x-lean-receipt'], request.headers()['x-lean-outlet'])
      return route.fulfill({ json: { current } })
    }
    if (pathname === '/api/readers') {
      if (request.method() === 'GET') {
        if (request.headers()['x-lean-receipt']) errors.push('Receipt sent with the public stream')
        return route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify(readers.read()) + '\n\n' })
      }
      const body = request.postDataJSON()
      if (body.choices !== null || body.consent !== false || readers.write(body) !== true) errors.push('Invalid withdrawal')
      return route.fulfill({ status: 204 })
    }
    await route.continue()
  })

  const period = observationPeriod()
  const receipt = randomBytes(32).toString('hex')
  const key = 'lean.community.media-v1.' + period
  const answers = { cna: ['blue'], musou: ['green'] }
  const submit = await page.request.post('/api/community', {
    headers: { origin },
    data: { action: 'submit', version: 'media-v1', period, receipt, revision: 0, consent: true, answers, channel: 'direct' },
  })
  assert.equal(submit.status(), 200)
  await page.goto('/previous/#/contribute')
  await expect(page.getByText(/找不到舊版群體統計的撤回憑證/)).toBeVisible()
  await expect(page.getByText('舊版即時觀察')).toHaveCount(0)
  await page.evaluate(([key, receipt]) => localStorage.setItem(key, receipt), [key, receipt])
  await page.goto('/previous/#/withdraw')
  await page.reload()
  const withdraw = page.getByRole('button', { name: /撤回回答/ })
  await expect(withdraw).toBeVisible()
  page.once('dialog', d => d.dismiss())
  await withdraw.click()
  assert.equal(requests.length, 0)

  await page.goto('/auth/google/callback?error=access_denied')
  await expect(page.getByRole('alert')).toContainText('Google 登入未完成')
  await expect(page).toHaveURL('/previous/#/history')
  await expect(page.locator('header .wordmark')).toBeVisible()
  await expect(page.getByRole('link', { name: '我的圖卡' })).toHaveAttribute('href', '/#/withdraw')
  await expect(page.getByRole('link', { name: '舊版作答紀錄' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: '使用 Google 登入' })).toBeInViewport({ ratio: 1 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const credentials = { username: 'reader', password: randomUUID() }
  const loginFields = async () => {
    await page.getByLabel('帳號', { exact: true }).fill(credentials.username)
    await page.getByLabel('密碼', { exact: true }).fill(credentials.password)
  }
  await button('註冊').click()
  await loginFields()
  await page.getByLabel('顯示名稱').fill('讀者')
  await button('建立帳號').click()
  await expect(page.getByRole('status')).toContainText('還沒有儲存')
  await expect(page.locator('.reader-profile bdi')).toHaveText('讀者')
  await expect(page.getByRole('heading', { name: '帳號與作答紀錄' })).toBeVisible()
  await expect(page.locator('.reader-empty a')).toHaveAttribute('href', '/#/withdraw')
  await expect(page.locator('.reader-empty a')).toBeInViewport({ ratio: 1 })
  const { user } = await (await page.request.get('/api/me')).json()
  const save = await page.request.post('/api/history', {
    headers: { origin, 'X-Lean-User': user.id }, data: { answers, period },
  })
  assert.equal(save.status(), 200)
  await button('重新整理').click()
  await page.locator('.account-records summary').click()
  await expect(page.locator('.reader-empty')).toHaveCount(0)
  await expect(page.locator('.account-records dl')).toContainText('沃草偏綠')
  await expect(page.getByText(/載入作答|開始標註|即時看板|新聞與議題/)).toHaveCount(0)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

  await page.getByRole('link', { name: '撤回舊版回答' }).click()
  await expect(page.getByRole('link', { name: '撤回舊版回答' })).toHaveAttribute('aria-current', 'page')
  await expect(button('提交回答')).toHaveCount(0)
  page.once('dialog', d => d.accept())
  await withdraw.click()
  await expect(page.getByRole('status')).toContainText('已撤回')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), null)
  assert.deepEqual(requests.slice(-2), ['/api/community', '/api/community'])

  const readerToken = randomBytes(32).toString('hex')
  for (const id of ['pts', 'musou']) {
    assert.equal(readers.write({ id, receipt: readerToken, choices: ['blue'], consent: true }), true)
  }
  await page.evaluate(token => localStorage.setItem('lean.realtime.receipt.v1', token), readerToken)
  await page.reload()
  await expect(button('查詢即時觀察')).toBeVisible()
  assert.equal(requests.filter(p => p.startsWith('/api/readers')).length, 0)
  await button('查詢即時觀察').click()
  await expect(button('撤回沃草的即時觀察')).toBeEnabled()
  assert.equal(queries.length, 2)
  assert(queries[1] - queries[0] >= 500)
  page.once('dialog', d => d.dismiss())
  await button('撤回沃草的即時觀察').click()
  assert.equal(readers.current(readerToken, 'musou'), true)
  page.once('dialog', d => d.accept())
  await button('撤回沃草的即時觀察').click()
  await expect(page.getByText(/已撤回對「沃草」/)).toBeVisible()
  assert.equal(readers.current(readerToken, 'musou'), false)
  assert.equal(readers.current(readerToken, 'pts'), true)
  assert.equal(await page.evaluate(() => localStorage.getItem('lean.realtime.receipt.v1')), readerToken)
  await page.getByRole('combobox').selectOption('pts')
  await button('查詢即時觀察').click()
  await expect(button('撤回公視新聞的即時觀察')).toBeEnabled()
  assert.equal(queries.length, 3)

  await page.getByRole('link', { name: '舊版作答紀錄' }).click()
  await expect(page.getByText('共 1 筆紀錄')).toBeVisible()
  page.once('dialog', d => d.accept())
  await button('刪除').click()
  await expect(page.getByRole('status')).toContainText('已刪除')
  await button('帳號設定').click()
  await page.getByLabel('顯示模式').selectOption('dark')
  await button('儲存設定').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('status')).toHaveText('設定已儲存')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button('登出').click()
  await loginFields()
  await button('登入').click()
  await expect(page.getByRole('status')).toContainText('還沒有儲存')
  await page.getByRole('link', { name: '回到 Lean' }).click()
  await expect(page).toHaveURL('/')
  for (const path of ['/previous/', '/previous/method/', '/previous/#/topics']) {
    await page.goto(path)
    await expect(page).toHaveURL('/')
  }
  assert.deepEqual(errors, [])
  console.log('Account, saved history, withdrawal and archived routes passed')
} finally {
  await browser.close()
  local.close()
  await app.close()
}
