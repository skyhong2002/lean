// Run after "vite build --mode duo". No production network or participant data.
import { chromium } from '@playwright/test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createReaderServer } from '../server/readerApi.ts'
import { duoStore } from '../server/duoStore.ts'

const owner = 'fixture'
const origin = 'https://duo.example'
const store = duoStore()
const html = readFileSync('private/duo/index.html', 'utf8')
const server = createReaderServer(origin, {
  owner,
  store,
  async assets(path, res) {
    if (path !== '/') {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html)
  },
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
if (!address || typeof address === 'string') throw Error()
const url = 'http://127.0.0.1:' + address.port + '/'
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
const errors: string[] = []
let writes = 0
async function open(width: number, hash = '') {
  const page = await browser.newPage({
    locale: 'zh-TW',
    viewport: { width, height: 844 },
    hasTouch: true,
    colorScheme: width === 430 ? 'dark' : 'light',
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'Tailscale-User-Login': owner },
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.route('**/*', async (route) => {
    const req = route.request()
    if (!req.url().startsWith(url)) {
      errors.push('outside request')
      return route.abort()
    }
    if (req.method() !== 'POST') return route.continue()
    // This loopback test stands in for a same-origin HTTPS preview.
    assert.equal(req.headers().origin, new URL(url).origin)
    writes++
    const response = await route.fetch({ headers: { ...req.headers(), origin }, maxRedirects: 0 })
    return route.fulfill({ response })
  })
  await page.goto(url + hash)
  return page
}
const button = (page: Awaited<ReturnType<typeof open>>, name: string) =>
  page.getByRole('button', { name, exact: true })
try {
  const partial = await open(390, '#wall')
  const row = partial.locator('.sb-row').nth(3)
  await row.evaluate((el) => {
    el.parentElement!.scrollTop = (el as HTMLElement).offsetTop + 32
  })
  await row.locator('label').nth(3).tap()
  assert.equal(await partial.locator('dialog').count(), 0)
  assert.equal(await partial.locator('.sb-row[data-position]').count(), 1)
  assert.equal(await row.getAttribute('data-position'), '3')
  await button(partial, '復原').tap()
  assert.equal(await partial.locator('.sb-row[data-position]').count(), 0)
  await partial.close()
  console.log('One tap on a partially visible row only edits that row, one undo clears it')
  const a = await open(390)
  await button(a, '傳空白邀請').tap()
  const link = await a.getByLabel('空白名單連結').inputValue()
  assert.equal(link, url + '#pair/cna,pts,udn')
  await button(a, '我來填這 3 家').tap()
  const b = await open(430, new URL(link).hash)
  await a.getByRole('radio').nth(4).tap()
  assert.equal(await a.locator('.slide-card strong').innerText(), '公視新聞')
  await button(a, '交換觀察').tap()
  assert.equal(await a.locator('.sp-select').count(), 0, 'incomplete challenge cannot export')
  await button(a, '關閉').tap()
  await button(a, '復原').tap()
  assert.equal(await a.locator('.slide-card strong').innerText(), '中央社')
  assert.equal(await b.getByRole('radio', { checked: true }).count(), 0)
  await button(a, '交換觀察').tap()
  assert.equal(await a.getByLabel('朋友的量尺文字卡').count(), 0)
  await button(a, '關閉').tap()
  for (const point of [4, 3, 0]) await a.getByRole('radio').nth(point).tap()
  assert.equal(await a.locator('canvas').count(), 0)
  await a.locator('.sp-select button').first().tap()
  await button(a, '預覽並複製文字卡（1 家）').tap()
  const card = await a.getByLabel('你的量尺文字卡').inputValue()
  assert.ok(card.includes('中央社') && !card.includes('公視') && !card.includes('聯合'))
  for (const point of [0, 3, 4]) await b.getByRole('radio').nth(point).tap()
  await b.locator('summary').filter({ hasText: '貼朋友' }).tap()
  await b.getByLabel('朋友的量尺文字卡').fill(card)
  await b.getByText('先聊中央社', { exact: false }).waitFor()
  assert.equal(await b.locator('.sp-pair').count(), 2)
  assert.equal(writes, 0)
  console.log('Two fresh contexts, no selected answers, scoped text exchange, no writes')
  for (const page of [a, b]) {
    await button(page, '關閉').tap()
    await button(page, '即時分布').tap()
    await page.locator('.live .pl-pick').tap()
    await page.locator('dialog .pl-pick').first().tap()
    await page.getByText('還沒有人填這一家').waitFor()
  }
  assert.equal(await button(a, '送出一份').isDisabled(), true)
  await a.getByRole('checkbox').check()
  await button(a, '送出一份').tap()
  await b.getByText('這一期有 1 份觀察').waitFor()
  assert.deepEqual(store.read()[0].counts, [0, 0, 0, 0, 1])
  await button(a, '改答').tap()
  await a.getByRole('radio').nth(1).tap()
  await a.getByRole('checkbox').check()
  await button(a, '更新一份').tap()
  await b.locator('.bar').nth(1).getByText('1', { exact: true }).waitFor()
  assert.deepEqual(store.read()[0].counts, [0, 1, 0, 0, 0])
  await a.reload()
  await button(a, '即時分布').tap()
  await button(a, '撤回這家').tap()
  await b.getByText('還沒有人填這一家').waitFor()
  assert.deepEqual(store.read(), [])
  assert.equal(writes, 3)
  console.log('First opt-in live in second context, edit replaces, reload and withdrawal, no remaining data')
  await a.close()
  await b.close()
  for (const width of [320, 375, 390, 414, 430, 1366, 1440, 1536]) {
    const page = await open(width)
    const check = async () =>
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await check()
    const touch = await page.context().newCDPSession(page)
    const box = (await page.locator('.slide-card').boundingBox())!
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    for (let i = 0; i <= 8; i++)
      await touch.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x - i * 12, y }],
      })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await page.locator('.slide-card strong').innerText(), '公視新聞')
    // Allow Chrome to finish the horizontal gesture before the next independent tap.
    await page.waitForTimeout(300)
    await button(page, '復原').tap()
    await button(page, '已填 0 / 3').waitFor()
    await button(page, '傳空白邀請').tap()
    await button(page, '選全部 61 家').tap()
    await button(page, '我來填這 61 家').tap()
    await check()
    if (width === 390) {
      for (let i = 0; i < 61; i++) {
        const index = await page.locator('.slide-index').innerText()
        assert.equal(index, String(i + 1).padStart(2, '0') + ' / 61')
        await page
          .getByRole('radio')
          .nth(i % 5)
          .tap()
      }
      await button(page, '全選已填').tap()
      assert.ok(
        await page.locator('canvas').evaluate((el) => el instanceof HTMLCanvasElement && el.height <= 4096),
      )
      await button(page, '關閉').tap()
      await button(page, '復原').tap()
      await button(page, '已填 60 / 61').waitFor()
    }
    await button(page, '我的光譜').tap()
    assert.equal(await page.locator('.sb-row').count(), 61)
    await check()
    await page.locator('.sb-row').first().locator('label').nth(3).tap()
    await page.locator('.sb-row').first().getByText('稍偏綠').waitFor()
    await button(page, '即時分布').tap()
    await check()
    await page.close()
    console.log(width, 'touch, auto advance, undo, 61, board, distribution, width OK')
  }
  assert.equal(writes, 3)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
