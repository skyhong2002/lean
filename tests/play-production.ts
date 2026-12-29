// Exercise the production entry point in a fully intercepted browser. The only
// test answers live in this process and never reach a user's browser or API.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
import { ALL_MEDIA } from '../src/catalog.ts'
import { observationPeriod } from '../src/model.ts'

const html = await readFile('private/production-play/index.html')
const rows = ALL_MEDIA.map(({ id, name }) => ({
  id,
  name,
  icon: '/media/' + id + '.png',
  reference: null,
  politics: null,
}))
const day = observationPeriod(new Date(Date.now() - 86400_000))
const origin = 'https://lean.invalid'
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
try {
  for (const width of [320, 1280]) {
    const mobile = width === 320
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 568 : 820 },
      hasTouch: mobile,
      isMobile: mobile,
      colorScheme: mobile ? 'dark' : 'light',
      locale: 'zh-TW',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(6000)
    let approved = false
    let offline = false
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', async (route) => {
      const request = route.request()
      const { origin: host, pathname } = new URL(request.url())
      if (host !== origin || request.method() !== 'GET' || request.headers()['x-lean-receipt']) {
        errors.push('Unexpected request: ' + pathname)
        return route.abort()
      }
      if (pathname === '/' || pathname === '/play/')
        return route.fulfill({ body: html, contentType: 'text/html' })
      if (pathname === '/api/play')
        return route.fulfill(
          offline
            ? { status: 503 }
            : { json: { rows, ranked: [], channels: {}, month: '', fetchedAt: new Date().toISOString() } },
        )
      if (pathname === '/api/play/reports') return route.fulfill({ json: {} })
      if (pathname === '/api/scale' || pathname === '/api/tiers') {
        const scale = pathname === '/api/scale'
        return route.fulfill({
          json: {
            period: observationPeriod(),
            active: true,
            paused: false,
            current: null,
            view: approved ? day : null,
            windows: approved
              ? [{ period: day, version: scale ? 'scale-v1' : 'tiers-v1', recruitment: '站內自願參與' }]
              : [],
            reports: approved
              ? [{ id: 'udn', total: scale ? 25 : 30, counts: Array(5).fill(scale ? 5 : 6) }]
              : [],
          },
        })
      }
      if (pathname.startsWith('/media/') || pathname.startsWith('/marks/'))
        return route.fulfill({ status: 404 })
      errors.push('Unexpected path: ' + pathname)
      return route.abort()
    })
    const q = (selector: string) => page.locator(selector)
    await page.goto(origin + '/')
    await expect(q('.dh-message')).toContainText('尚無通過審核')
    await expect(q('.dh-play')).toBeInViewport({ ratio: 1 })
    await q('.dh-play').click()
    await expect(q('.slide-card strong')).toHaveText(rows[0].name)
    await expect(q('.slide-card strong')).not.toHaveClass('pl-sr')
    await q('.slide-scale button').first().click()
    await expect(q('.slide-card strong')).toHaveText(rows[1].name)
    approved = true
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('已評 1 家')
    await expect(q('.dh-total')).toContainText('25 則立場標註')
    await expect(q('.tp-dist dd')).toHaveText(Array(5).fill('5 份'))
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    assert.equal(await overflow(), false)
    await page.getByRole('button', { name: '從夯到拉', exact: true }).click()
    await expect(q('.dh-total')).toContainText('30 則評價')
    await expect(q('.tp-dist dd')).toHaveText(Array(5).fill('6 份'))
    await q('.dh-rate').click()
    await expect(q('.tl-current')).toHaveAccessibleName(/聯合新聞網/)
    // Empty row space can turn into an edit control after a rating.
    // Hit-test on each click to exercise both the capture and target guards.
    if (!mobile) {
      const row = q('[data-level="1"] .tl-target')
      const box = await row.boundingBox()
      assert(box)
      const x = box.x + box.width * 0.75
      const y = box.y + box.height / 2
      for (const time of [1000, 1130, 1260, 1390]) {
        await page.evaluate(
          ({ x, y, time }) => {
            const click = new MouseEvent('click', { bubbles: true, detail: 1, clientX: x, clientY: y })
            Object.defineProperty(click, 'timeStamp', { value: time })
            document.elementFromPoint(x, y)!.dispatchEvent(click)
          },
          { x, y, time },
        )
      }
      await expect(q('.tl-members button')).toHaveCount(1)
      await expect(q('.tl-instruction')).toContainText('連點只算一次')
    }
    approved = false
    await page.goBack()
    await expect(q('.dh-message')).toContainText('尚無通過審核的評價')
    await expect(q('.dh-total')).toHaveCount(0)
    await q('.dh-more').click()
    await expect(q('.dh-grid button')).toHaveCount(rows.length)
    assert.equal(await overflow(), false)
    await page.getByRole('button', { name: '媒體立場', exact: true }).click()
    await q('.dh-directory input').fill('公視')
    await q('.dh-grid button').first().click()
    await expect(q('.slide-card strong')).toContainText('公視')
    page.on('dialog', (d) => d.accept())
    await page.goto(origin + '/play/')
    await expect(q('.slide-card')).toBeVisible()
    offline = true
    await page.goto(origin + '/')
    await q('.dh-manage > summary').click()
    await expect(q('.dh-offline a[href*="withdraw"]')).toBeVisible()
    await expect(q('.dh-offline .tp-community')).toHaveCount(2)
    assert.deepEqual(errors, [])
    console.log(width, '首頁、兩種統計、直接作答、返回與斷線撤回入口通過')
    await page.close()
  }
} finally {
  await browser.close()
}
