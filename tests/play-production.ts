// Exercise the production entry point in a fully intercepted browser. The only
// test answers live in this process and never reach a user's browser or API.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
import { ALL_MEDIA } from '../src/catalog.ts'
import { LIVE_POLICY } from '../src/liveContract.ts'

const html = await readFile('private/production-play/index.html')
const rows = ALL_MEDIA.map(({ id, name }) => ({
  id,
  name,
  icon: '/media/' + id + '.png',
  reference: null,
  politics: null,
}))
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
    let provider: 'google' | 'password' | null = null
    let failed = false
    let active = true
    let tierVotes = true
    let showReference = false
    let answers: Record<string, number> = {}
    let revision = 0
    const changes: string[] = []
    let offline = false
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.context().addCookies([{ name: 'logged-in', value: 'check-public-reads', url: origin }])
    await page.route('**/*', async (route) => {
      const request = route.request()
      const { origin: host, pathname } = new URL(request.url())
      const headers = await request.allHeaders()
      if (
        host !== origin ||
        (request.method() !== 'GET' && pathname !== '/api/live/scale/mine') ||
        headers['x-lean-receipt']
      ) {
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
      if (pathname === '/api/me')
        return route.fulfill({
          json: {
            google: true,
            media: true,
            user: provider ? { id: provider, provider, name: '本機讀者' } : null,
          },
        })
      if (pathname === '/api/live/scale/mine') {
        if (provider !== 'google' || headers['x-lean-user'] !== 'google' || !headers.cookie)
          errors.push('Invalid session')
        if (request.method() !== 'GET') {
          changes.push(request.method())
          if (request.method() === 'POST') {
            const body = request.postDataJSON()
            if (!body.consent || body.policy !== LIVE_POLICY || body.revision !== revision || !active)
              errors.push('Invalid consent or revision')
            answers = { ...answers, ...body.answers }
          } else {
            if (headers['x-lean-revision'] !== String(revision)) errors.push('Wrong withdrawal revision')
            answers = {}
          }
          revision++
        }
        return route.fulfill({ json: { active, answers, revision } })
      }
      if (pathname.startsWith('/api/live/')) {
        if (headers.cookie || headers['x-lean-user']) errors.push('Public request received identity')
        if (pathname === '/api/live/reference') {
          if (!showReference) return route.fulfill({ json: { references: [] } })
          const now = Date.now()
          const reference = {
            topic: '隔離測試議題',
            target: '測試對象',
            start: now - 86400000,
            end: now - 1000,
            generatedAt: now - 500,
            expiresAt: now + 60000,
            model: 'sky-fast',
            sources: [
              {
                mediaId: 'udn',
                articleId: 123,
                url: 'https://article.invalid/123',
                publishedAt: now - 60000,
                chars: 512,
                headlineTone: '無法判斷',
                tone: '多方並陳',
              },
            ],
          }
          return route.fulfill({ json: { references: [reference, { ...reference, expiresAt: now - 1 }] } })
        }
        if (failed) return route.fulfill({ status: 503 })
        if (pathname === '/api/live/tiers')
          return route.fulfill({
            json: { active, rows: tierVotes ? [{ mediaId: 'udn', counts: [1, 0, 0, 0, 1] }] : [] },
          })
        if (pathname === '/api/live/scale')
          return route.fulfill({
            json: {
              active,
              rows: Object.entries(answers).map(([mediaId, index]) => ({
                mediaId,
                counts: [0, 1, 2, 3, 4].map((i) => Number(i === index)),
              })),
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
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    const focus = () =>
      page.evaluate(() => {
        window.dispatchEvent(new Event('focus'))
      })
    const change = () =>
      page.evaluate(() => {
        window.dispatchEvent(new Event('lean-live-change'))
      })
    const escape = () => page.keyboard.press('Escape')
    const compare = async () => {
      if (mobile) await page.getByRole('button', { name: '開啟導覽選單' }).click()
      await page.getByRole('button', { name: '朋友對照' }).click()
    }
    await expect(q('.dh-message')).toContainText('還沒有評分')
    await expect(q('.dh-column')).toHaveCount(5)
    await expect(q('.dh-bar')).toHaveCount(0)
    await expect(q('.dh-total strong')).toHaveText('0')
    await expect(q('.dh-play')).toContainText('5 家')
    await expect(q('.dh-play')).toBeInViewport({ ratio: 1 })
    await expect(q('.dh-footer')).toBeVisible()
    await q('.dh-method').click()
    await expect(q('.dh-guide')).toContainText('人少時')
    await expect(q('.dh-header .wordmark')).toBeVisible()
    await escape()
    await q('.dh-play').click()
    await expect(q('.slide-card strong')).toHaveText(rows[0].name)
    await expect(q('.slide-card strong')).not.toHaveClass('pl-sr')
    await q('.slide-scale button').first().click()
    await expect(q('.slide-card strong')).toHaveText(rows[1].name)
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('已評 1 / 5')
    await expect(q('.dh-total strong')).toHaveText('0')
    await q('.dh-mine').click()
    await q('[data-scope=scale] > summary').click()
    await expect(q('.live-submission a[href="/auth/google"]')).toBeVisible()
    provider = 'password'
    await focus()
    await expect(q('.live-submission')).toContainText('切換目前登入的帳號')
    await expect(q('.live-submit')).toHaveCount(0)
    provider = 'google'
    await focus()
    await expect(q('.live-risk')).toContainText('第一筆起即時公開')
    await expect(q('.live-risk')).toContainText('推知你的選擇')
    await expect(q('.live-submit')).toBeDisabled()
    assert.deepEqual(changes, [])
    await q('.tp-agree input').check()
    await q('.live-submit').click()
    await expect(q('.live-notice')).toContainText('已提交 1 家')
    await expect(q('.dh-total strong')).toHaveText('1')
    await expect(q('.dh-bar')).toHaveCount(1)
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('lean-live-change', { detail: { kind: 'scale', source: 'poster' } }))
    })
    await expect(q('.live-notice')).toBeEmpty()
    await q('.live-sent summary').click()
    await expect(q('.live-sent li')).toHaveCount(1)
    provider = null
    await page.evaluate(() => {
      const port = new BroadcastChannel('lean-session')
      port.postMessage('changed')
      port.close()
    })
    await expect(q('.live-submission a[href="/auth/google"]')).toBeVisible()
    await expect(q('.live-sent')).toHaveCount(0)
    await escape()
    const initial = q('.dh-splits summary .pl-initial').first()
    await expect(initial).toBeVisible()
    assert.equal(await initial.evaluate((el) => getComputedStyle(el).marginLeft), '0px')
    await q('.dh-splits summary').first().click()
    await expect(q('.dh-splits dd')).toHaveText(['1 筆', '0 筆', '0 筆', '0 筆', '0 筆'])
    active = false
    provider = 'google'
    await q('.dh-mine').click()
    await q('[data-scope=scale] > summary').click()
    await expect(q('.live-submission')).toContainText('暫停收件')
    page.on('dialog', (d) => d.accept())
    await q('.live-withdraw').click()
    await expect(q('.dh-total strong')).toHaveText('0')
    await expect(q('.dh-message')).toContainText('仍可試玩')
    await escape()
    assert.deepEqual(changes, ['POST', 'DELETE'])
    active = true
    failed = true
    await change()
    await expect(q('.dh-total strong')).toHaveText('—')
    failed = false
    await q('.dh-retry').click()
    await expect(q('.dh-total strong')).toHaveText('0')
    assert.equal(await overflow(), false)
    await page.getByRole('button', { name: '從夯到拉', exact: true }).click()
    await expect(q('.dh-total strong')).toHaveText('2')
    await q('.dh-splits summary').click()
    await expect(q('.dh-splits dd')).toHaveText(['1 筆', '0 筆', '0 筆', '0 筆', '1 筆'])
    await q('.dh-rate').click()
    await expect(q('.tl-current')).toHaveAccessibleName(/聯合新聞網/)
    await q('.tl-return .pl-link').first().click()
    await q('.dh-pick').click()
    await q('.dh-picker .pl-row button').last().click()
    await q('.dh-picklist button').nth(1).click()
    await q('.dh-picklist button').nth(2).click()
    await expect(q('.dh-picker .pl-main')).toContainText('2 家')
    await q('.dh-picker input').fill('zzz')
    await expect(q('.dh-picklist button')).toHaveCount(0)
    await q('.dh-filters button').getByText('已選', { exact: true }).click()
    await expect(q('.dh-picklist button')).toHaveCount(2)
    await q('.dh-picker .pl-main').click()
    await expect(q('.tl-current')).toBeVisible()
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
    } else {
      await q('[data-level="1"] .tl-target').click()
      await expect(q('.tl-members button')).toHaveCount(1)
    }
    tierVotes = false
    await page.goBack()
    await expect(q('.dh-message')).toContainText('還沒有評分')
    await expect(q('.dh-total strong')).toHaveText('0')
    await compare()
    await expect(q('dialog[open] .friend-copy')).toContainText('複製評價卡 · 1 家')
    await page.goBack()
    await expect(q('.tl-current')).toBeVisible()
    await expect(q('dialog[open]')).toHaveCount(0)
    await q('.tl-return .pl-link').first().click()
    await expect(q('.dh-play')).toContainText('已評 1 / 2')
    while (await q('.dh-directory .dh-more').count()) await q('.dh-directory .dh-more').click()
    await expect(q('.dh-grid button')).toHaveCount(rows.length)
    assert.equal(await overflow(), false)
    await page.getByRole('button', { name: '媒體立場', exact: true }).click()
    await q('.dh-directory input').fill('公視')
    await q('.dh-grid button').first().click()
    await expect(q('.slide-card strong')).toContainText('公視')
    await q('.slide-scale button').last().click()
    await expect(q('.round-end .round-list button')).toHaveCount(1)
    await q('.round-next').click()
    await expect(q('.slide-card')).toBeVisible()
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('5 家')
    await page.goto(origin + '/play/')
    await expect(q('.slide-card')).toBeVisible()
    await page.goto(origin + '/#/contribute/udn,cna')
    await expect(q('.dh-play')).toContainText('2 家')
    await compare()
    await expect(q('dialog[open] #sp-pasted')).toBeVisible()
    await escape()
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('2 家')
    await q('.dh-play').click()
    await expect(q('.slide-card strong')).toContainText('聯合')
    await page.goto(origin + '/#sources')
    await q('.dh-source-list input').fill('udn')
    await expect(q('.dh-source-list')).toContainText('聯合新聞網')
    await page.getByRole('button', { name: '關閉來源對照' }).click()
    await q('.dh-play').click()
    await expect(q('.slide-card')).toBeVisible()
    showReference = true
    await q('.dh-back').click()
    await expect(q('.dh-ai summary')).toHaveCount(1)
    await expect(q('.dh-dialog')).toHaveCount(0)
    await expect(q('.dh-ai')).toContainText('不計入讀者評分')
    await expect(q('.dh-total strong')).toHaveText('0')
    await q('.dh-ai summary').click()
    await expect(q('.dh-ai')).toContainText('sky-fast')
    await expect(q('.dh-ai strong')).toHaveText('全文 多方並陳')
    await q('.dh-ai article button').click()
    await expect(q('.slide-card strong')).toContainText('聯合')
    offline = true
    await page.goto(origin + '/?offline')
    await expect(q('.dh-offline a[href*="withdraw"]')).toBeVisible()
    await expect(q('.dh-offline .tp-community')).toHaveCount(2)
    assert.deepEqual(changes, ['POST', 'DELETE'])
    assert.deepEqual(errors, [])
    console.log(width, '首頁、兩種統計、直接作答、返回與斷線撤回入口通過')
    await page.close()
  }
} finally {
  await browser.close()
}
