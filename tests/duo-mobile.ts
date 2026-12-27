// Run after "vite build --mode duo". No production network or participant data.
import AxeBuilder from '@axe-core/playwright'
import { chromium } from '@playwright/test'
import { strict as assert } from 'node:assert'
import { once, EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createReaderServer } from '../server/readerApi.ts'
import { observationPeriod } from '../src/model.ts'
import { ALL_MEDIA } from '../src/catalog.ts'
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
async function open(width: number, hash = '', markup = '') {
  const context = await browser.newContext({
    locale: 'zh-TW',
    viewport: { width, height: 844 },
    hasTouch: true,
    colorScheme: width === 430 ? 'dark' : 'light',
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'Tailscale-User-Login': owner },
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await context.route('**/*', async (route) => {
    const req = route.request()
    if (!req.url().startsWith(url)) {
      errors.push('outside request')
      return route.abort()
    }
    if (markup && req.url() === url)
      return route.fulfill({
        contentType: 'text/html;charset=utf-8',
        body: html.replace('<div id="root">', () => markup + '<div id="root">'),
      })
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
async function audit(page: Awaited<ReturnType<typeof open>>) {
  const report = await new AxeBuilder({ page })
    .withRules(['color-contrast', 'label-content-name-mismatch'])
    .analyze()
  assert.deepEqual(
    report.violations.map(({ id, nodes }) => [id, nodes.map((n) => n.target)]),
    [],
  )
}
try {
  const sources = [
    {
      youtubeId: 'UC' + 'a'.repeat(22),
      title: '範例新聞',
      note: '請區分來賓和編輯部',
      id: '23',
      referenceOnly: true,
    },
    { youtubeId: 'UC' + 'b'.repeat(22), title: '影音存檔' },
  ]
  const directory = ALL_MEDIA.map((item, i) => ({
    id: item.id,
    name: item.name,
    icon: '',
    channels: i === 0 ? sources : [],
  }))
  const markup = '<script type="application/json" id="duo-media">' + JSON.stringify(directory) + '</script>'
  const reference = await open(390, '#pair', markup)
  await button(reference, '看報導').tap()
  const dialog = reference.getByRole('dialog')
  await dialog.getByText('影音參考 · 2 個頻道').tap()
  await dialog.getByText('請區分來賓和編輯部').waitFor()
  await dialog.getByText('有影目錄暫查不到此頻道。').waitFor()
  const links = dialog.locator('details a')
  assert.equal(await links.count(), 3)
  const [from, to] = observationPeriod().replaceAll('/', '-').split(' – ')
  assert.deepEqual(await links.evaluateAll((nodes) => nodes.map((el) => (el as HTMLAnchorElement).href)), [
    'https://www.youtube.com/channel/' + sources[0].youtubeId,
    'https://youtube.observe.tw/videos?channelId=23&from=' + from + '&to=' + to,
    'https://www.youtube.com/channel/' + sources[1].youtubeId,
  ])
  for (const link of await links.all()) {
    assert.equal(await link.getAttribute('rel'), 'noreferrer noopener')
    assert.equal(await link.getAttribute('target'), '_blank')
  }
  await button(reference, '繼續填寫').tap()
  await reference.getByRole('radio').nth(4).tap()
  await button(reference, '看報導').tap()
  assert.equal(await dialog.locator('details').count(), 0)
  await button(reference, '繼續填寫').tap()
  await button(reference, '復原').tap()
  await button(reference, '我的光譜').tap()
  await reference.locator('.sb-news').first().tap()
  await dialog.getByText('影音參考 · 2 個頻道').waitFor()
  assert.equal(writes, 0)
  await reference.context().close()
  console.log('Direct and tracked video references, period, source scope, undo and no writes')
  const partial = await open(390, '#wall')
  await audit(partial)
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
  await partial.context().close()
  console.log('One tap on a partially visible row only edits that row, one undo clears it')
  const small = await open(320, '#pair/' + ALL_MEDIA.slice(0, 8).map((m) => m.id).join(','))
  await small.setViewportSize({ width: 320, height: 568 })
  for (let i = 0; i < 8; i++) await small.getByRole('radio').nth(i % 5).tap()
  await button(small, '全選已填').tap()
  await button(small, '預覽並複製文字卡（8 家）').tap()
  for (const denied of [true, false]) {
    await small.evaluate((denied) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          async writeText() {
            if (denied) throw new DOMException('Denied', 'NotAllowedError')
          },
        },
      })
    }, denied)
    await button(small, '複製這 8 家的答案').tap()
    const notice = small.getByText(
      denied ? '請長按文字卡，選取全部後複製。' : '已複製文字卡，可以和朋友交換。',
      { exact: true },
    )
    await notice.waitFor()
    assert.ok(
      await notice.evaluate(async (el) => {
        return new Promise<boolean>((resolve) => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect()
            resolve(entry.intersectionRatio > 0.99)
          })
          observer.observe(el)
        })
      }),
      'Copy feedback must be fully visible without scrolling past the poster',
    )
  }
  await small.context().close()
  console.log('320×568 clipboard refusal and success visible in the share dialog')
  const a = await open(390)
  await audit(a)
  await a.getByText('滑卡放手或點刻度，就記下答案').waitFor()
  await button(a, '略過').tap()
  await button(a, '已填 0 / 3').waitFor()
  await button(a, '復原').tap()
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
  await a.getByText('交換文字卡就能比對', { exact: true }).waitFor()
  assert.equal(await a.locator('canvas').count(), 0)
  await a.locator('.sp-select button').first().tap()
  const copyCard = button(a, '預覽並複製文字卡（1 家）')
  const picture = button(a, '分享圖片')
  assert.ok((await copyCard.boundingBox())!.y < (await picture.boundingBox())!.y)
  await copyCard.tap()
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
  const sibling = await a.context().newPage()
  sibling.setDefaultTimeout(5000)
  await sibling.goto(url + '#live')
  await button(sibling, '我來填').tap()
  await sibling.getByRole('radio').nth(2).tap()
  await sibling.getByRole('checkbox').check()
  assert.equal(await button(sibling, '送出一份').isEnabled(), true)
  assert.equal(await button(a, '送出一份').isDisabled(), true)
  await a.getByRole('checkbox').check()
  await button(a, '送出一份').tap()
  await b.getByText('這一期有 1 份觀察').waitFor()
  await b.getByText('份數不等於人數', { exact: false }).waitFor()
  await button(sibling, '撤回這家').waitFor()
  assert.equal(await button(b, '撤回這家').count(), 0)
  assert.equal(await sibling.getByRole('checkbox').isChecked(), false)
  await sibling.getByRole('checkbox').check()
  assert.deepEqual(store.read()[0].counts, [0, 0, 0, 0, 1])
  await button(a, '改答').tap()
  await a.getByRole('radio').nth(1).tap()
  await a.getByRole('checkbox').check()
  await button(a, '更新一份').tap()
  await b.locator('.bar').nth(1).getByText('1', { exact: true }).waitFor()
  assert.deepEqual(store.read()[0].counts, [0, 1, 0, 0, 0])
  await sibling.locator('.bar').nth(1).getByText('1', { exact: true }).waitFor()
  await sibling.locator('input[type=checkbox]:not(:checked)').waitFor()
  assert.equal(await button(sibling, '更新一份').isDisabled(), true)
  await a.reload()
  await button(a, '即時分布').tap()
  await button(a, '撤回這家').tap()
  await b.getByText('還沒有人填這一家').waitFor()
  await sibling.getByText('還沒有人填這一家').waitFor()
  await button(sibling, '撤回這家').waitFor({ state: 'hidden' })
  await button(sibling, '送出一份').waitFor()
  assert.equal(await button(sibling, '送出一份').isDisabled(), true)
  await sibling.close()
  assert.deepEqual(store.read(), [])
  assert.equal(writes, 3)
  console.log('First opt-in live in second context, edit replaces, reload and withdrawal, no remaining data')
  await a.context().close()
  await b.context().close()
  // A POST can reach the server even when its response never arrives.
  const tab = await open(390, '#live')
  await button(tab, '我來填').tap()
  await tab.getByRole('radio').nth(2).tap()
  const peer = await tab.context().newPage()
  peer.setDefaultTimeout(5000)
  await peer.goto(url + '#live')
  await button(peer, '我來填').tap()
  await peer.getByRole('radio').nth(3).tap()
  await peer.getByRole('checkbox').check()
  const gate = new EventEmitter()
  let mode = 'lost'
  await tab.route('**/api/readers', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const lost = mode === 'lost'
    if (!lost) await once(gate, 'release')
    writes++
    const response = await route.fetch({ headers: { ...route.request().headers(), origin }, maxRedirects: 0 })
    assert.equal(response.status(), 204)
    if (!lost) return route.fulfill({ response })
    await once(gate, 'release')
    return route.abort()
  })
  await tab.getByRole('checkbox').check()
  await button(tab, '送出一份').tap()
  await peer.getByText('這一期有 1 份觀察').waitFor()
  await button(peer, '送出一份').tap()
  await tab.locator('.bar').nth(3).getByText('1', { exact: true }).waitFor()
  await button(tab, '撤回這家').waitFor()
  await peer.getByRole('checkbox').check()
  gate.emit('release')
  await peer.locator('input[type=checkbox]:not(:checked)').waitFor()
  await button(tab, '撤回這家').waitFor()
  assert.equal(await tab.getByRole('checkbox').isChecked(), false)
  assert.equal(writes, 5)
  // Switch away and remount Live before a withdrawal reaches the server.
  mode = 'delayed'
  // Deliver the remount deterministically before the real 8s request deadline,
  // independent of touch animations and background-tab throttling.
  await tab.bringToFront()
  const completed = tab.waitForResponse((res) => res.request().method() === 'POST')
  const posted = tab.waitForRequest((req) => req.method() === 'POST')
  await button(tab, '撤回這家').tap()
  await posted
  await button(tab, '我的光譜').evaluate((el) => (el as HTMLElement).click())
  await button(tab, '即時分布').evaluate((el) => (el as HTMLElement).click())
  await button(tab, '撤回這家').waitFor()
  await tab.getByRole('checkbox').evaluate((el) => (el as HTMLInputElement).click())
  assert.equal(await tab.getByRole('checkbox').isChecked(), true)
  gate.emit('release')
  assert.equal((await completed).status(), 204)
  await tab.getByText('還沒有人填這一家').waitFor()
  await button(tab, '撤回這家').waitFor({ state: 'hidden' })
  await button(peer, '撤回這家').waitFor({ state: 'hidden' })
  assert.equal(await tab.getByRole('checkbox').isChecked(), false)
  assert.deepEqual(store.read(), [])
  assert.equal(writes, 6)
  console.log('Late failed response and delayed withdrawal after remount recheck without replaying consent')
  await tab.context().close()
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
    await page.context().close()
    console.log(width, 'touch, auto advance, undo, 61, board, distribution, width OK')
  }
  assert.equal(writes, 6)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
