// Exercise the private play bundle without posting any data to a deployed service.
import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { tierCommunity } from '../server/community.ts'
import { observationPeriod } from '../src/model.ts'

const file = process.argv[2] ?? 'private/play/index.html'
const html = await readFile(file, 'utf8')
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
const db = new DatabaseSync(':memory:')
const ballot = tierCommunity(db, randomBytes(32), true)
const origin = 'https://lean.invalid'
try {
  // Only this isolated, disposable in-memory database receives test answers.
  mock.timers.enable({ apis: ['Date'], now: Date.now() - 86400_000 })
  const yesterday = observationPeriod()
  for (let i = 0; i < 25; i++)
    ballot.write({
      action: 'submit',
      period: yesterday,
      version: 'tiers-v1',
      receipt: randomBytes(32).toString('hex'),
      revision: 0,
      consent: true,
      answers: { setn: i % 5 },
    })
  mock.timers.reset()
  ballot.manage('approve', { period: yesterday })

  for (const width of [320, 1280]) {
    const mobile = width === 320
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 580 : 850 },
      isMobile: mobile,
      hasTouch: mobile,
      locale: 'zh-TW',
      colorScheme: mobile ? 'light' : 'dark',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(4500)
    const errors: string[] = []
    const sent: Record<string, unknown>[] = []
    const q = (s: string) => page.locator(s)
    const activate = async (s: string) => (mobile ? q(s).first().tap() : q(s).first().click())
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    const period = observationPeriod()
    await page.route(/^https?:/, async (route) => {
      const r = route.request()
      const u = new URL(r.url())
      if (mobile || u.origin !== origin || !['/', '/api/tiers'].includes(u.pathname)) {
        errors.push('Unexpected network request')
        return route.abort()
      }
      if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
      if (r.headers().cookie || r.headers().authorization) errors.push('Unexpected credentials')
      if (r.method() === 'POST') {
        const body = r.postDataJSON()
        sent.push(body)
        if (r.headers().origin !== origin) errors.push('Incorrect POST origin')
        return route.fulfill({ json: ballot.write(body) })
      }
      const p = u.searchParams.get('period')!
      const data = ballot.read(p, r.headers()['x-lean-receipt'] ?? '', null)
      return route.fulfill({
        json: { ...data, current: data.current && { revision: data.current.revision } },
      })
    })
    await page.clock.install()
    await page.goto((mobile ? pathToFileURL(file).href : origin + '/') + '#tier')
    const help = q('.tl-return .pl-icon')
    assert.equal(await help.innerText(), mobile ? '說明' : '匿名與說明')
    assert.ok(await help.locator('svg').isVisible())
    assert.ok((await help.getAttribute('aria-label'))!.includes(await help.innerText()))
    assert.ok(await q('.tl-bar').evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.ok(
      await q('.tl-target').evaluateAll(
        (keys) => keys.length === 5 && keys.every((k) => k.clientWidth === k.parentElement!.clientWidth),
      ),
    )
    const preview = q('.tl-target[data-preview=true]:focus')
    const current = await q('.tl-current').getAttribute('aria-label')
    for (const [key, label] of [
      ['ArrowDown', '夯'],
      ['ArrowUp', '拉完了'],
    ]) {
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur())
      await page.keyboard.press(key)
      assert.equal(await preview.locator('b').innerText(), label)
      await page.keyboard.press('Escape')
      assert.equal(await q('.tl-members button').count(), 0)
    }
    for (const [i, label] of ['夯', '頂級', '人上人', 'NPC', '拉完了'].entries()) {
      await page.keyboard.press(String(i + 1))
      assert.equal(await preview.locator('b').innerText(), label)
      assert.ok((await q('.tl-instruction').innerText()).includes('預選「' + label + '」'))
      assert.equal(await q('.tl-current').getAttribute('aria-label'), current)
      assert.equal(await q('.tl-members button, .tl-undo').count(), 0)
    }
    for (const flags of [
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { shiftKey: true },
      { isComposing: true },
      { repeat: true },
    ]) {
      await preview.dispatchEvent('keydown', { key: '2', bubbles: true, ...flags })
      assert.equal(await preview.locator('b').innerText(), '拉完了')
    }
    await page.keyboard.press('Control+Enter')
    await page.keyboard.press('Shift+Space')
    await page.keyboard.press('ArrowUp')
    assert.equal(await preview.locator('b').innerText(), 'NPC')
    await page.keyboard.press('Escape')
    await q('.tl-board:focus').waitFor()
    assert.equal(await q('.tl-target[data-preview=true], .tl-members button').count(), 0)

    // The search owns digits. A keyboard pick lands on the group, not on an answer.
    await q('.tl-pick').press('Enter')
    const search = page.getByRole('searchbox', { name: '搜尋媒體' })
    await search.press('1')
    assert.equal(await search.inputValue(), '1')
    await search.fill('自由')
    await search.press('ArrowDown')
    await page.keyboard.press('Enter')
    await q('.tl-board:focus').waitFor()
    assert.match((await q('.tl-current').getAttribute('aria-label'))!, /自由時報/)
    await page.keyboard.press('Enter')
    assert.equal(await q('dialog, .tl-members button').count(), 0)
    await page.keyboard.press('ArrowDown')
    assert.equal(await preview.locator('b').innerText(), '夯')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await page.keyboard.press('Enter')
    assert.equal(await q('.tl-members button').count(), 1)
    assert.match((await q('[data-level="0"] .tl-members button').getAttribute('aria-label'))!, /自由時報/)

    // Cancelling a preview during an edit keeps the original grade and the edit open.
    await q('.tl-pick').press('Enter')
    await search.fill('自由時報')
    await search.press('Enter')
    await q('[data-level="0"] .tl-target:focus').waitFor()
    await page.keyboard.press('3')
    await page.keyboard.press('Escape')
    assert.ok(await q('.tl-keep').isVisible())
    assert.match(await q('.tl-instruction').innerText(), /目前在「夯」/)
    await page.keyboard.press('Escape')
    await q('.tl-members button:focus').waitFor()
    await page.keyboard.press('4')
    await page.keyboard.press('Space')
    assert.equal(await q('[data-level="3"] .tl-members button').count(), 1)
    assert.equal(await q('.tl-members button').count(), 2)
    // Exact event times keep the two tap cadences independent of browser speed.
    await page.clock.pauseAt(Date.now() + 60_000)
    const tapAt = (selector: string, at: number) =>
      q(selector).evaluate((button, time) => {
        const event = new MouseEvent('click', { bubbles: true, detail: 1 })
        Object.defineProperty(event, 'timeStamp', { value: time })
        button.dispatchEvent(event)
      }, at)
    for (const at of [0, 130, 280, 430]) await tapAt('[data-level="1"] .tl-target', 1000 + at)
    assert.equal(await q('[data-level="1"] .tl-members button').count(), 1)
    assert.match(await q('.tl-instruction').innerText(), /連點只算一次/)
    await tapAt('[data-level="2"] .tl-target', 1580)
    assert.equal(await q('[data-level="2"] .tl-members button').count(), 0)
    for (let i = 0; i < 5; i++) await tapAt('[data-level="2"] .tl-target', 1780 + 200 * i)
    assert.doesNotMatch(await q('.tl-instruction').innerText(), /連點只算一次/)
    assert.equal(await q('[data-level="2"] .tl-members button').count(), 5)
    const skippedName = (await q('.tl-current').getAttribute('aria-label'))!.split('，')[0]
    await tapAt('.tl-tools button:last-child', 2800)
    assert.equal(await q('.tl-skipped').innerText(), '已略過 ' + skippedName)
    const afterSkip = await q('.tl-current').getAttribute('aria-label')
    await tapAt('.tl-tools button:last-child', 2950)
    // The hint expires 1300 ms after the last blocked tap, even if it was already visible.
    await page.clock.fastForward(150)
    await tapAt('.tl-tools button:last-child', 3100)
    assert.equal(await q('.tl-current').getAttribute('aria-label'), afterSkip)
    await page.clock.fastForward(1299)
    assert.match(await q('.tl-instruction').innerText(), /連點只算一次/)
    await page.clock.fastForward(1)
    await page.getByText('連點只算一次').waitFor({ state: 'hidden' })
    await page.clock.setSystemTime(Date.now())
    await page.clock.resume()
    assert.equal(sent.length, 0)
    await page.reload()
    await q('.tl-current').press('Enter')
    await activate('.tl-sheet .pl-pick')
    await q('.tl-current:focus').waitFor()
    for (const flags of [{ isComposing: true }, { ctrlKey: true }, { shiftKey: true }]) {
      await q('.tl-current').dispatchEvent('keydown', { key: 'ArrowDown', bubbles: true, ...flags })
      assert.equal(await q('.tl-current:focus').count(), 1)
    }
    await page.keyboard.press('ArrowUp')
    assert.equal(await preview.locator('b').innerText(), '拉完了')
    await page.keyboard.press('Escape')
    await q('.tl-current').press('ArrowDown')
    assert.equal(await preview.locator('b').innerText(), '夯')
    assert.equal(await q('.tl-members button').count(), 0)
    await page.keyboard.press('Escape')
    await activate('[data-level="0"] .tl-target')
    // Deliberately rate the next outlet after the pointer repeat guard.
    await page.waitForTimeout(220)
    await activate('[data-level="2"] .tl-target')
    const pending = await q('.tl-current').getAttribute('aria-label')
    const logo = q('[data-level="2"] .tl-members button')
    const id = await logo.getAttribute('data-outlet')
    await logo.press('Enter')
    assert.equal(await q('[data-level="2"] .tl-target:focus').count(), 1)
    await page.keyboard.press('ArrowUp')
    assert.equal(await q('[data-level="1"] .tl-target:focus').count(), 1)
    await page.keyboard.press('Escape')
    assert.equal(await q('[data-level="2"] [data-outlet]:focus').getAttribute('data-outlet'), id)
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await q('[data-level="3"] [data-outlet]:focus').getAttribute('data-outlet'), id)
    assert.equal(await q('.tl-current').getAttribute('aria-label'), pending)
    const answers = await page
      .locator('.tl-members button')
      .evaluateAll((els) =>
        Object.fromEntries(
          els.map((el) => [
            el.getAttribute('data-outlet')!,
            Number(el.closest('[data-level]')!.getAttribute('data-level')),
          ]),
        ),
      )
    assert.equal(Object.keys(answers).length, 2)
    await activate('.tp-button')
    await activate('.tp-friends button')
    const card = await q('.tp-friends textarea[readonly]').inputValue()
    const text = page.getByLabel('朋友的文字卡')
    await text.fill('這是我的評價\n' + card.replace('　夯', '　拉完了') + '\n你剛剛玩五段量尺了嗎？')
    assert.equal(await q('.tp-friends tbody tr').count(), 2)
    assert.match(await q('.friend-score').innerText(), /1 家不同/)
    if (mobile) {
      assert.equal(await q('.sp-back-card').innerText(), '看圖卡')
      await activate('.friend-close')
      await q('.friend-close[data-confirm=true]:focus').waitFor()
      await activate('.sp-back-card')
      await q('.tl-preview canvas').waitFor()
      await activate('.sp-back-compare')
      await q('dialog[aria-label="比對文字卡"] .friend-result table').waitFor()
      assert.equal(await q('.sp-back-card').innerText(), '回圖卡')
      assert.match(await q('.friend-score').innerText(), /1 家不同/)
      await q('.friend-close[data-confirm=false]').press('Enter')
      await q('.friend-close[data-confirm=true]').waitFor()
      await page.keyboard.press('Escape')
      await q('.friend-close[data-confirm=false]:focus').waitFor()
      assert.equal(await q('.tp-friends tbody tr').count(), 2)
    }
    await activate('.friend-reset')
    assert.equal(await text.inputValue(), '')
    // Losing only the invitation is fine. Losing one rating must be detected.
    await text.fill(card.split('\n').slice(0, -1).join('\n'))
    assert.equal(await q('.tp-friends tbody tr').count(), 2)
    await activate('.friend-reset')
    await text.fill(card.split('\n').slice(0, -2).join('\n'))
    assert.equal(await q('.tp-friends table').count(), 0)
    await text.fill(card + '\n' + card.split('\n')[1])
    assert.equal(await q('.tp-friends table').count(), 0)
    assert.ok(await q('dialog[open]').evaluate((e) => e.scrollWidth <= e.clientWidth))
    assert.equal(sent.length, 0)
    if (mobile) {
      assert.equal(await q('.tp-agree').count(), 0)
      assert.ok(await q('.friend-close').isHidden())
      assert.ok(await q('.friend-fold').isHidden())
      // First Back cancels an incomplete replacement. The second leaves the sheet.
      await page.goBack()
      await q('.friend-result table').waitFor()
      assert.equal(await q('.friend-result tbody tr').count(), 2)
      assert.equal(await q('.friend-cancel').count(), 0)
      await q('.friend-close[data-confirm=false] + .friend-fold:last-child').waitFor()
      await page.goBack()
      await q('dialog').waitFor({ state: 'detached' })
      assert.equal(await q('.tl-members button').count(), 2)
      await activate('.tp-button')
      assert.equal(await text.inputValue(), '')
    } else {
      await q('.tp-dist').waitFor()
      assert.deepEqual(await q('.tp-dist dd').allTextContents(), Array(5).fill('5 份'))
      await page.getByText(/自願提交我的評價/).click()
      const send = q('.tp-dialog .pl-main')
      assert.ok(await send.isDisabled())
      // A user who blocks persistent storage must never lose their only path to withdrawal.
      await page.evaluate(() =>
        Object.defineProperty(localStorage, 'setItem', {
          value: () => {
            throw Error('Blocked')
          },
          configurable: true,
        }),
      )
      await activate('.tp-agree input')
      await send.click()
      await page.getByText(/尚未送出/).waitFor()
      assert.equal(sent.length, 0)
      assert.ok(await send.isDisabled())
      await page.evaluate(() => Reflect.deleteProperty(localStorage, 'setItem'))
      await activate('.tp-agree input')
      await send.click()
      await page.getByText(/已提交，/).waitFor()
      assert.equal(sent.length, 1)
      const receipt = await page.evaluate(
        (period) => localStorage.getItem('lean.community.tiers-v1.' + period),
        period,
      )
      assert.match(receipt!, /^[0-9a-f]{64}$/)
      assert.deepEqual(sent[0], {
        action: 'submit',
        version: 'tiers-v1',
        revision: 0,
        period,
        consent: true,
        answers,
        receipt,
      })
      await page.reload()
      await activate('.tp-button')
      await page.getByText(/已提交/).waitFor()
      page.once('dialog', (d) => void d.accept())
      await activate('.tp-dialog button[aria-label^="撤回"]')
      await page.getByText(/已撤回/).waitFor()
      assert.deepEqual(sent[1], { action: 'withdraw', version: 'tiers-v1', period, receipt, revision: 1 })
      assert.equal(await page.evaluate(() => localStorage.length), 0)
      assert.equal(ballot.read(period, receipt!, null).current, null)
      // Unconfirmed receipts are retained until the server closes that day.
      for (const target of [period, yesterday]) {
        const key = 'lean.community.tiers-v1.' + target
        await page.evaluate((key) => localStorage.setItem(key, '1'.repeat(64)), key)
        await page.reload()
        await activate('.tp-button')
        page.once('dialog', (d) => void d.accept())
        await activate('.tp-dialog button[aria-label^="撤回"]')
        await page.getByText(target === period ? /保留憑證/ : /本期已結束/).waitFor()
        assert.equal(
          await page.evaluate((key) => localStorage.getItem(key), key),
          target === period ? '1'.repeat(64) : null,
        )
        await page.evaluate((key) => localStorage.removeItem(key), key)
      }
    }
    await page.keyboard.press('Escape')
    await q('dialog').waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
    await page.close()
    console.log(width, mobile ? '本機比較與返回通過' : '統計、同意與撤回通過')
  }
} finally {
  mock.timers.reset()
  await browser.close()
  db.close()
}
