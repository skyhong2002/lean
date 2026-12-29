import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
const url = pathToFileURL(process.argv[2] ?? 'private/play/index.html').href
try {
  for (const width of [320, 390, 430, 728]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 580 : 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: width === 430 ? 'dark' : 'light',
      locale: 'zh-TW',
      reducedMotion: 'reduce',
    })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (req) => {
      if (req.url().startsWith('http')) errors.push('Unexpected network request')
    })
    await page.route(/^https?:/, (route) => route.abort())
    page.setDefaultTimeout(3000)
    await page.goto(url)
    const el = (selector: string) => page.locator(selector)
    const tap = (selector: string) => el(selector).first().tap()
    const panel = async (name: string) => {
      await page.evaluate(() => scrollTo(0, 0))
      await tap('.pl-top .pl-icon')
      await page.getByRole('navigation').getByText(name).tap()
    }
    const close = () => tap('.pl-head button')
    const check = async () => {
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(document.images).every((img) => img.naturalWidth > 0),
        ),
      )
      assert.deepEqual(errors, [])
    }
    const news = async (selector: string) => {
      await tap(selector)
      assert.ok(
        (await el('.pl-article').count()) > 0 ||
          (await el('dialog')
            .getByText(/超出觀察期間|查無符合|尚無本機|不符合觀察範圍/)
            .count()),
      )
      await check()
      await close()
    }
    const touch = await page.context().newCDPSession(page)
    async function drag(from: string, target: string | number, offset = 0) {
      const a = (await el(from).first().boundingBox())!
      a.x += offset
      const b =
        typeof target === 'string' ? (await el(target).first().boundingBox())! : { ...a, x: a.x + target }
      for (let i = 0; i <= 8; i++) {
        const x = ((a.x + a.width / 2) * (8 - i)) / 8 + ((b.x + b.width / 2) * i) / 8
        const y = ((a.y + a.height / 2) * (8 - i)) / 8 + ((b.y + b.height / 2) * i) / 8
        await touch.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y }],
        })
      }
      await page.waitForTimeout(140) // Hold the chosen position briefly before release.
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(450) // Let touch fling cancellation settle before a new gesture.
    }
    await el('.slide-card').waitFor()
    const selected = () => el('.slide-scale [aria-checked=true]').getAttribute('title')
    const names = await page.evaluate(() =>
      JSON.parse(document.getElementById('play-data')!.textContent!).rows.map(
        (m: { name: string }) => m.name,
      ),
    )
    const pending = async (index: number, answered: number) => {
      assert.equal(await el('.slide-card strong').innerText(), names[index - 1])
      assert.ok((await el('.pl-progress').getAttribute('aria-label'))?.includes('已填 ' + answered + ' 家'))
      assert.equal(await el('.slide-scale [aria-checked=true]').count(), 0)
    }
    const ranked: string[] = await page.evaluate(
      () => JSON.parse(document.getElementById('play-data')!.textContent!).ranked,
    )
    if (ranked[0] === 'yahoo' && ranked.length >= 4) assert.match(names[3], /Yahoo/)
    if (width === 390) {
      const box = (await el('.slide-deck').boundingBox())!
      for (const direction of [-1, 1]) {
        for (const delta of [0, 25, 55, 92])
          await touch.send('Input.dispatchTouchEvent', {
            type: delta ? 'touchMove' : 'touchStart',
            touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + direction * delta }],
          })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await pending(1, 0)
        assert.equal(await el('.slide-scope').innerText(), direction < 0 ? '中間請點「多方並陳」' : '')
      }
      await el('.slide-card').tap()
      await pending(1, 0)
      assert.match(await el('.slide-scope').innerText(), /多方並陳/)
      // Thumb arcs on the card can reach 45 degrees. Steeper gestures
      // still show cancellation without committing a vote.
      for (const [dx, dy] of [
        [65, 80],
        [-65, -80],
        [65, 65],
        [-65, 65],
        [90, 90],
      ]) {
        for (let i = 0; i <= 8; i++)
          await touch.send('Input.dispatchTouchEvent', {
            type: i ? 'touchMove' : 'touchStart',
            touchPoints: [
              { x: box.x + box.width / 2 + (dx * i) / 8, y: box.y + box.height / 2 + (dy * i) / 8 },
            ],
          })
        const miss = Math.abs(dy) > Math.abs(dx)
        const expected = miss ? '放開取消' : dx > 0 ? '稍偏綠' : '稍偏藍'
        assert.equal(await el('.slide-stamp').innerText(), expected)
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        if (miss) {
          await pending(1, 0)
          assert.match(await el('.slide-scope').innerText(), /再橫一點/)
        } else {
          await pending(2, 1)
          assert.equal(await el('.pl-last b').textContent(), expected)
          await tap('.pl-feedback .pl-link')
          await pending(1, 0)
        }
      }
      await panel('整排拖放')
      for (let i = 0; i < 2; i++) await el('.sb-row').nth(i).locator('input').nth(i).tap()
      const third = el('.sb-row').nth(2)
      await third.locator('.sb-news').tap()
      await el('dialog .rp-answer button').nth(2).tap()
      assert.equal(await third.getAttribute('data-position'), '2')
      await panel('從夯到拉')
      await el('.tl-current').waitFor()
      await page.waitForFunction(() => history.state?.leanPlaySheet === 1)
      await page.goBack()
      await el('.pl-top .pl-icon:focus').waitFor()
      await page.waitForFunction(() => history.state?.leanPlaySheet === 1)
      assert.equal(await third.getAttribute('data-position'), '2')
      await tap('.sb-back')
      await pending(4, 3)
      if (ranked[0] === 'yahoo') {
        const scope = el('.slide-scope')
        assert.match(await scope.innerText(), /Yahoo/)
        for (let i = 0; i <= 8; i++)
          await touch.send('Input.dispatchTouchEvent', {
            type: i ? 'touchMove' : 'touchStart',
            touchPoints: [{ x: box.x + box.width / 2 - (65 * i) / 8, y: box.y + box.height / 2 + 10 * i }],
          })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await pending(4, 3)
        assert.match(await scope.innerText(), /再橫一點/)
        await scope.filter({ hasText: 'Yahoo' }).waitFor()
        await el('.slide-scale button').nth(3).tap()
        await tap('.pl-edit')
        const actions = await el('.slide-actions button').evaluateAll((buttons) =>
          buttons.map((button) => button.getBoundingClientRect()),
        )
        assert.equal(actions.length, 3)
        assert.ok(actions.every((r) => r.width >= 44 && r.height >= 44))
        const [picker, articles, skip] = actions
        // The report strip sits between the mark and the rail. The picker
        // and skip controls keep their order under the five keys.
        const grip = (await el('.slide-grip').boundingBox())!
        const mark = (await el('.slide-wordmark').boundingBox())!
        assert.ok(mark.y + mark.height <= articles.y && articles.bottom <= grip.y)
        assert.ok(picker.right <= skip.x && Math.abs(picker.y - skip.y) <= 1)
        assert.ok(articles.width >= 0.8 * width)
        const edit = (await el('.slide-deck').boundingBox())!
        for (const [dx, dy] of [
          [65, 80],
          [80, 0],
        ]) {
          for (let i = 0; i <= 8; i++)
            await touch.send('Input.dispatchTouchEvent', {
              type: i ? 'touchMove' : 'touchStart',
              touchPoints: [
                { x: edit.x + edit.width / 2 + (dx * i) / 8, y: edit.y + edit.height / 2 + (dy * i) / 8 },
              ],
            })
          if (!dy) await el('.slide-stamp').filter({ hasText: '維持稍偏綠' }).waitFor()
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          if (dy) {
            await scope.filter({ hasText: /再橫一點/ }).waitFor()
            assert.equal(await selected(), '稍偏綠')
          } else {
            await pending(5, 4)
            assert.equal(await el('.pl-last b').textContent(), '稍偏綠')
            await el('.pl-feedback .pl-link').press('Enter')
            await pending(4, 3)
          }
        }
      }
      await page.reload()
      await pending(1, 0)
    }
    assert.equal(await page.getByRole('button', { name: '下一家' }).count(), 0)
    assert.equal(await el('.slide-scale [role=radio]').count(), 5)
    assert.doesNotMatch(
      (await el('.pl-top, .pl-intro, .slide-play > :not(.slide-news), .pl-dock').allInnerTexts()).join(' '),
      /左滑|右滑|也可點|填一家|答案不上傳|近 28 天|整體印象/,
    )
    assert.equal(await el('.pl-preview').isVisible(), true)
    assert.equal(await el('.pl-preview').count(), 1)
    assert.equal((await el('.pl-preview').innerText()).trim(), '預覽分享圖卡')
    assert.match(await el('h1').innerText(), /這家媒體的政治報導\s*偏哪邊/)
    assert.doesNotMatch(await el('.slide-play').innerText(), /近四週|近\s*28\s*天/)
    assert.equal(await el('.pl-dock .pl-main').count(), 0)
    await tap('.pl-preview')
    assert.ok(await el('.pl-sample canvas').isVisible())
    assert.match(await el('.pl-head').innerText(), /分享圖卡示意/)
    assert.equal(await el('dialog a, dialog .sp-mark, dialog .sp-actions').count(), 0)
    if (width === 390) {
      await el('.pl-sample .pl-main').press('Enter')
      await el('.slide-scale:focus').waitFor()
      await page.keyboard.press('Enter')
      assert.equal(await el('dialog').count(), 0)
    } else {
      await tap('.pl-sample .pl-main')
      await el('.slide-scale:focus').waitFor()
    }
    await pending(1, 0)
    if (width === 320) {
      const middle = page.getByRole('radio', { name: '多方並陳，呈現不同立場' })
      assert.equal(await middle.innerText(), '多方並陳')
      assert.equal(await middle.getAttribute('aria-checked'), 'false')
      // A small drift inside the middle key is still a tap. Returning
      // from another band must cancel, including at the same final offset.
      const central = (await middle.boundingBox())!
      const midway = (await el('.slide-grip').boundingBox())!
      for (const [surface, offsets, accepts] of [
        [midway, [0], false],
        [midway, [0, 65, 0], false],
        [central, [0, 13], true],
        [central, [0, -17], true],
        [central, [0, -65, -17], false],
      ] as const) {
        for (const [n, offset] of offsets.entries()) {
          await touch.send('Input.dispatchTouchEvent', {
            type: n ? 'touchMove' : 'touchStart',
            touchPoints: [{ x: surface.x + surface.width / 2 + offset, y: surface.y + surface.height / 2 }],
          })
          if (!n && surface === midway) assert.match(await el('.slide-scope').innerText(), /多方並陳/)
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        if (accepts) {
          await pending(2, 1)
          assert.equal(await el('.pl-last b').innerText(), '多方並陳')
          await tap('.pl-feedback .pl-link')
        }
        await pending(1, 0)
      }
      for (const surface of [midway, central]) {
        for (const sign of [-1, 1]) {
          for (const [i, dx] of [70, 43, 4].entries()) {
            await touch.send('Input.dispatchTouchEvent', {
              type: i ? 'touchMove' : 'touchStart',
              touchPoints: [
                { x: surface.x + surface.width / 2 + sign * dx, y: surface.y + surface.height / 2 },
              ],
            })
          }
          await el('.slide-stamp').filter({ hasText: '多方並陳' }).waitFor()
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await pending(2, 1)
          assert.equal(await el('.pl-last b').innerText(), '多方並陳')
          await tap('.pl-feedback .pl-link')
        }
      }
      for (const startingPoint of ['.slide-wordmark', '.slide-grip']) {
        await drag(startingPoint, 33)
        await pending(1, 0)
        await drag(startingPoint, 40)
        await pending(2, 1)
        assert.equal(await el('.pl-last b').textContent(), '稍偏綠')
        assert.equal(await middle.getAttribute('aria-checked'), 'false')
        await tap('.pl-feedback .pl-link')
      }
      const grip = (await el('.slide-grip').boundingBox())!
      const cx = grip.x + grip.width / 2
      // Mobile Chrome can retarget a tap in the gap to either the rail or a key.
      for (const button of await el('.slide-scale button').all()) {
        const box = (await button.boundingBox())!
        const gapY = (box.y + grip.y + grip.height) / 2
        await page.touchscreen.tap(box.x + box.width / 2, gapY)
        await pending(1, 0)
      }
      // Reject browser retargeting across adjacent keys or outside the card.
      const band = (await el('.slide-scale').boundingBox())!
      const boundary = band.x + band.width * 0.6
      for (const [x, y] of [
        [Math.floor(boundary), band.y + 6],
        [Math.ceil(boundary), band.y + 6],
        [band.x - 7, band.y + 28],
        [band.x + band.width + 7, grip.y + grip.height / 2],
      ]) {
        await page.touchscreen.tap(x, y)
        await pending(1, 0)
      }
      // Short thumb drags can select the adjacent colour on a small screen.
      // At the top edge of the rail or just above it on the card,
      // the badge needs to clear the finger. The card uses swipe distance.
      for (const sign of [-1, 1]) {
        for (const [start, top, end] of [
          [0, 22, 40],
          [-24, 1, 64],
          [0, -36, 65],
        ]) {
          for (const [i, dx] of [start, (start + end) / 2, end].entries()) {
            await touch.send('Input.dispatchTouchEvent', {
              type: i ? 'touchMove' : 'touchStart',
              touchPoints: [{ x: cx + sign * dx, y: grip.y + top }],
            })
          }
          const stamp = el('.slide-stamp')
          const expected = sign > 0 ? '稍偏綠' : '稍偏藍'
          await stamp.filter({ hasText: expected }).waitFor()
          const box = (await stamp.boundingBox())!
          const landing = (await el('.slide-scale [data-active=true]').boundingBox())!
          assert.ok(Math.abs(box.x + box.width / 2 - landing.x - landing.width / 2) < 1)
          const gap = grip.y - box.y - box.height
          if (top < 18) assert.ok(gap >= 18 - top && gap <= 35 - top)
          else assert.ok(Math.abs(gap) <= 12)
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await pending(2, 1)
          assert.equal(await el('.pl-last b').innerText(), expected)
          await tap('.pl-feedback .pl-link')
          await pending(1, 0)
        }
      }
      // On a shallow diagonal even the release point must not cover the badge.
      for (const [step, x] of [cx - 58, cx - 29, cx].entries()) {
        await touch.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y: grip.y - 23 - 21 * step }],
        })
      }
      await el('.slide-stamp').filter({ hasText: '稍偏綠' }).waitFor()
      const diagonal = (await el('.slide-stamp').boundingBox())!
      assert.ok(diagonal.y + diagonal.height <= grip.y - 65 - 18)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      await pending(1, 0)
      // Edge grip, then adjacent dot. Escape must cancel even if the
      // touch doesn't end until after the keystroke.
      for (const sign of [-1, 1]) {
        for (const [start, end, cancel] of [
          [19, 0, true],
          [19, 0, false],
          [25, -5, false],
          [-25, 5, false],
          [25, -10, false],
          [-25, 10, false],
          [-24, 6, false],
        ] as const) {
          for (const [index, dx] of [start, 34, grip.width / 4 + end].entries()) {
            await touch.send('Input.dispatchTouchEvent', {
              type: index ? 'touchMove' : 'touchStart',
              touchPoints: [{ x: cx + sign * dx, y: grip.y + grip.height / 2 }],
            })
          }
          await page.evaluate(
            () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
          )
          assert.equal(await el('.slide-stamp').innerText(), sign === 1 ? '稍偏綠' : '稍偏藍')
          if (cancel) await page.keyboard.press('Escape')
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          if (!cancel) {
            await pending(2, 1)
            assert.equal(await el('.pl-last b').innerText(), sign === 1 ? '稍偏綠' : '稍偏藍')
            await tap('.pl-feedback .pl-link')
          }
          await pending(1, 0)
        }
      }
    }
    if (width === 320) {
      await page.reload()
      await el('.slide-card').waitFor()
      await page.keyboard.press('ArrowRight')
      await pending(1, 0)
      assert.match(await el('.slide-stamp').innerText(), /稍偏綠/)
      await page.keyboard.press('Enter')
      await pending(2, 1)
      await tap('.pl-progress')
      await el('dialog .pl-pick').nth(4).tap()
      await pending(5, 1)
      await tap('.pl-dock .pl-main')
      await tap('.sp-selection summary')
      await tap('.sp-zoom')
      await page.goBack()
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      assert.equal(await el('dialog[open]').count(), 1)
      assert.equal(await el('.sp-selection[open]').count(), 1)
      await page.goBack()
      await el('.sp-selection:not([open])').waitFor()
      assert.equal(await el('dialog[open]').count(), 1)
      await page.goBack()
      await el('dialog').waitFor({ state: 'detached' })
      await pending(5, 1)
      const newsBox = (await el('.slide-news').boundingBox())!
      await tap('.pl-edit')
      assert.deepEqual(await el('.slide-news').boundingBox(), newsBox)
      await page.touchscreen.tap(newsBox.x + newsBox.width / 2, newsBox.y + newsBox.height / 2)
      assert.ok((await el('dialog .pl-head').innerText()).includes(names[0]))
      const back = (await el('.pl-foot .rp-back').boundingBox())!
      const returnTap = () => page.touchscreen.tap(back.x + back.width / 2, back.y + back.height / 2)
      await returnTap()
      await page.waitForTimeout(165)
      await returnTap()
      assert.equal(await selected(), '稍偏綠')
      await tap('.pl-back')
      await pending(5, 1)
      await tap('.pl-edit')
      assert.equal(await selected(), '稍偏綠')
      const actions = await el('.slide-actions button').evaluateAll((buttons) =>
        buttons.map((button) => button.getBoundingClientRect()),
      )
      assert.equal(actions.length, 3)
      assert.ok(
        actions.every((r, i) => r.width >= 44 && r.height >= 44 && (!i || r.x >= actions[i - 1].right)),
      )
      await el('.slide-scale button').nth(1).tap()
      await pending(5, 1)
      assert.equal(await el('.pl-last b').innerText(), '稍偏藍')
      await tap('.pl-feedback .pl-link')
      assert.equal(await selected(), '稍偏綠')
      await tap('.pl-back')
      await pending(5, 1)
      await page.setViewportSize({ width: 844, height: 390 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1))
      assert.ok(
        await el('.slide-scale b').evaluateAll((labels) =>
          labels.every((label) => label.clientWidth <= label.parentElement!.clientWidth),
        ),
      )
      await page.setViewportSize({ width, height: 580 })
      let warned = false
      page.once('dialog', async (modal) => {
        warned = modal.type() === 'beforeunload'
        await modal.accept()
      })
      await page.reload()
      assert.ok(warned)
      await pending(1, 0)
      for (const scale of [1.4, 2]) {
        await touch.send('Emulation.setPageScaleFactor', { pageScaleFactor: scale })
        await el('.pl-stage[data-zoomed=true]').waitFor()
        await drag('.slide-card', -109)
        await pending(1, 0)
      }
      await touch.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      await el('.pl-stage[data-zoomed=false]').waitFor()

      // A blank central band must not be the starting point of a magnified
      // two-outlet card. Centre the full row in the lowest band.
      // At 220ms a repeated tap on the same answer can still be a double tap.
      // The rejected second tap must not postpone the next deliberate one.
      const tick = (await el('.slide-scale button').nth(4).boundingBox())!
      let origin: number
      const repeat = async (seconds: number, target = tick) => {
        const timestamp = origin + seconds
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          timestamp,
          touchPoints: [{ x: target.x + target.width / 2, y: target.y + target.height / 2 }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          timestamp: timestamp + 0.02,
          touchPoints: [],
        })
      }
      // A burst of short taps must never spill onto the next outlet.
      await page.waitForTimeout(490)
      origin = Date.now() / 1000 - 0.45
      await repeat(0)
      await repeat(0.15, (await el('.slide-scale button').nth(2).boundingBox())!)
      await pending(2, 1)
      await page.reload()
      await page.waitForTimeout(490)
      origin = Date.now() / 1000 - 0.45
      for (const t of [0, 0.13, 0.26, 0.39]) await repeat(t)
      await pending(2, 1)
      await page.reload()
      await pending(1, 0)
      await page.waitForTimeout(480)
      origin = Date.now() / 1000 - 0.45
      await repeat(0)
      await pending(2, 1)
      await repeat(0.22)
      await pending(2, 1)
      await repeat(0.25)
      await pending(3, 2)
      await tap('.pl-dock .pl-main')
      await el('.sp-preview[aria-busy=false]').waitFor()
      await tap('.sp-zoom')
      const fullView = (await el('.sp-enlarged canvas').boundingBox())!
      assert.ok(
        fullView.x >= 0 && fullView.x + fullView.width <= width && fullView.y + fullView.height <= 580,
      )
      await tap('.sp-scale')
      assert.ok(
        await el('.sp-pan[data-zoom=true]').evaluate((pan) => {
          const left = pan.scrollLeft + pan.clientWidth / 2
          return (
            Math.abs(left - pan.scrollWidth / 2) <= 1 &&
            Math.abs(pan.scrollWidth - pan.clientWidth * 2) <= 1 &&
            Math.abs(pan.scrollTop + pan.clientHeight - (pan.scrollHeight * (1500 - 76)) / 1500) <= 2
          )
        }),
      )
      await page.keyboard.press('Escape')
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      await close()
      await page.reload()
      await pending(1, 0)
      // A picker row can close on top of the reports shortcut. A reader can
      // tap there again to look up that outlet without editing their answer.
      const reports = (await el('.slide-news').boundingBox())!
      const x = reports.x + reports.width / 2
      const y = reports.y + reports.height / 2
      await tap('.pl-progress')
      const outlet = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('.pl-pick')?.querySelector('b')?.textContent,
        [x, y],
      )
      assert.ok(outlet)
      await page.touchscreen.tap(x, y)
      await page.waitForTimeout(200)
      await page.touchscreen.tap(x, y)
      await el('.pl-news').waitFor()
      assert.ok((await el('.pl-head').innerText()).includes(outlet))
      await close()
      await page.reload()
      await pending(1, 0)
      // Jumping past unanswered outlets must not lose the resume position.
      for (const action of ['undo', 'refill']) {
        await tap('.pl-progress')
        await el('dialog .pl-pick').nth(4).tap()
        await tap('.slide-scale button')
        await pending(6, 1)
        await tap('.pl-edit')
        await tap('.pl-clear')
        await pending(5, 0)
        if (action === 'undo') {
          await tap('.pl-feedback .pl-link')
          await tap('.pl-back')
        } else {
          await el('.slide-scale button').nth(1).tap()
        }
        await pending(6, 1)
        await page.reload()
        await pending(1, 0)
      }
    }
    if (width === 390) {
      for (const name of ['公民行動', '更生新聞']) {
        await tap('.pl-progress')
        await el('dialog .pl-pick').filter({ hasText: name }).first().tap()
        await tap('.slide-news')
        assert.doesNotMatch(
          await el('.pl-stories').innerText(),
          /【(?:新聞稿|聲明)\s*】|來稿照登[／/]|\uFFFD/,
        )
        if (await el('.pl-skip-reference').count()) {
          assert.doesNotMatch(await el('.pl-news > p').last().innerText(), /關鍵字/)
          const source = await el('.slide-card strong').textContent()
          await tap('.pl-skip-reference')
          await el('dialog').waitFor({ state: 'detached' })
          assert.notEqual(await el('.slide-card strong').textContent(), source)
          await tap('.pl-feedback .pl-link')
          assert.equal(await el('.slide-card strong').textContent(), source)
        } else await close()
        if (name === '更生新聞') {
          assert.ok(
            await el('.slide-thumb').evaluate(
              (icon) => getComputedStyle(icon).color !== getComputedStyle(icon).backgroundColor,
            ),
          )
        }
      }
      await tap('.pl-progress')
      await el('.pl-pick').filter({ hasText: '三立新聞網' }).first().tap()
      await tap('.slide-news')
      await tap('.pl-video summary')
      const videoLists = el('.pl-video a[href*="youtube.observe.tw/videos"]')
      const labels = await videoLists.evaluateAll((links) =>
        links.map((link) => link.getAttribute('aria-label')),
      )
      assert.ok(labels.length > 1)
      assert.equal(new Set(labels).size, labels.length)
      for (const link of await videoLists.all()) {
        const title = await link.locator('..').locator('a').first().innerText()
        assert.ok((await link.getAttribute('aria-label'))?.includes(title.trim()))
        assert.ok((await link.boundingBox())!.height >= 44)
        const params = new URL((await link.getAttribute('href'))!).searchParams
        assert.ok(params.get('from') && params.get('to'))
      }
      await close()
      for (const [name, yt, channel] of [
        ['Yahoo', 'UCxZfa0CeFxtTw3ukM8B-75w', '269'],
        ['LINE TODAY', 'UCmMnzrvnsSnv-0u9M1Rxiqw', '515'],
        ['世界新聞網', 'UCkohPTwjkan3z7_cPylpTKg', ''],
        ['蕃新聞', 'UC_2dHXoVBGjPNXrVv6LxT8A', ''],
      ]) {
        await tap('.pl-progress')
        await el('.pl-pick').filter({ hasText: name }).first().tap()
        await tap('.slide-news')
        if (name === 'Yahoo') assert.equal(await el('.pl-article[href*="tw.stock.yahoo.com"]').count(), 0)
        if (await el('.pl-stories .pl-article').count()) {
          const source = await el('.pl-source-note').innerText()
          assert.match(source, /「(?:立院|立委|政治)」相關|近期報導/)
          assert.doesNotMatch(source, /預設「|搜尋「/)
          assert.equal(source.includes('關鍵字查無可用結果'), source.includes('不限主題'))
        }
        await tap('.pl-video summary')
        const links = el('.pl-video a')
        assert.equal(await links.count(), channel ? 2 : 1)
        assert.equal(await links.first().getAttribute('href'), 'https://www.youtube.com/channel/' + yt)
        if (channel)
          assert.equal(
            new URL((await links.last().getAttribute('href'))!).searchParams.get('channelId'),
            channel,
          )
        await check()
        await close()
      }
      await page.reload()
      await pending(1, 0)
    }
    if (width === 390) {
      for (const key of ['Enter', 'Space']) {
        const skipAction = page.getByRole('button', { name: '不熟略過' })
        await skipAction.focus()
        // A busy test runner can pause between two keyboard.press calls
        // longer than the guard. Send trusted key events 80ms apart.
        const fields = key === 'Enter'
          ? { key, code: key, text: '\r', windowsVirtualKeyCode: 13 }
          : { key: ' ', code: key, text: ' ', windowsVirtualKeyCode: 32 }
        await page.waitForTimeout(900)
        const start = Date.now() / 1000 - 0.8
        for (let i = 1; i <= 3; i++) {
          for (const offset of [0, 0.08]) {
            const timestamp = start + (i - 1) * 0.32 + offset
            await touch.send('Input.dispatchKeyEvent', { ...fields, type: 'keyDown', timestamp })
            await touch.send('Input.dispatchKeyEvent', {
              ...fields, text: '', type: 'keyUp', timestamp: timestamp + 0.035,
            })
          }
          await pending(i + 1, 0)
          assert.match(await el('.slide-scope').innerText(), /連點只算一次/)
          assert.ok((await el('.pl-progress').getAttribute('aria-label'))?.includes('略過 ' + i + '，'))
          assert.ok(await skipAction.evaluate((e) => e === document.activeElement))
        }
        await page.keyboard.press('ArrowLeft')
        assert.match(await el('.slide-stamp').innerText(), /稍偏藍/)
        await page.keyboard.press('Enter')
        await pending(5, 1)
        await page.reload()
        await pending(1, 0)
      }
      const skip = (await el('.slide-actions button:last-child').boundingBox())!
      // Repeated skips may be deliberate even while a repeat on an
      // answer at the same cadence is still guarded.
      // Chrome clamps timestamps before navigation to zero.
      await page.waitForTimeout(600)
      const skipOrigin = Date.now() / 1000 - 0.56
      for (const [i, elapsed] of [0, 0.12, 0.25, 0.5].entries()) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          timestamp: skipOrigin + elapsed,
          touchPoints: [{ x: skip.x + skip.width / 2, y: skip.y + skip.height / 2 }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          timestamp: skipOrigin + elapsed + 0.02,
          touchPoints: [],
        })
        await pending([2, 2, 3, 4][i], 0)
      }
      await page.reload()
      await pending(1, 0)
      // Timestamp the two taps so a slow test runner cannot turn 50ms into a deliberate skip.
      await page.waitForTimeout(190)
      const pair = Date.now() / 1000 - 0.12
      for (const offset of [0, 0.05]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          timestamp: pair + offset,
          touchPoints: [{ x: skip.x + skip.width / 2, y: skip.y + skip.height / 2 }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          timestamp: pair + offset + 0.02,
          touchPoints: [],
        })
      }
      await pending(2, 0)
      assert.equal(await el('.slide-scale button').nth(2).innerText(), '多方並陳')
      await tap('.pl-edit')
      assert.equal(await el('.slide-actions button').count(), 2)
      assert.equal(await el('.pl-back').innerText(), '返回')
      assert.equal(await el('.slide-correction').innerText(), '已略過')
      await page.keyboard.press('Escape')
      await pending(2, 0)
      assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /略過 1/)
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      assert.ok(await el('.pl-example').isVisible())
      assert.equal((await el('.pl-example').innerText()).trim(), '預覽分享圖卡')
      await el('.pl-preview').waitFor({ timeout: 2400 })
      // Restoring the original, untouched all-answers default must include
      // the next answer. A deliberate subset stays fixed across restore.
      for (const scope of ['default', 'subset', 'fixed']) {
        for (const i of [0, 1]) {
          await el('.slide-scale button').nth(i).tap()
          await page.waitForTimeout(230)
        }
        await tap('.pl-dock .pl-main')
        await tap('.sp-selection summary')
        const auto = page.getByRole('switch', { name: '自動全選' })
        if (scope === 'fixed') await auto.tap()
        await el('.sp-select .pl-pick').nth(1).tap()
        assert.equal(await auto.getAttribute('aria-checked'), 'false')
        if (scope !== 'subset') await el('.sp-select .pl-pick').nth(1).tap()
        if (scope === 'default') {
          assert.equal(await auto.getAttribute('aria-checked'), 'true')
          await auto.tap()
          assert.equal(await auto.getAttribute('aria-checked'), 'false')
          await auto.tap()
        }
        if (scope === 'fixed') assert.equal(await auto.getAttribute('aria-checked'), 'false')
        await page.getByText('全部取消', { exact: true }).tap()
        await page.getByText('還原選取', { exact: true }).tap()
        await tap('.sp-done')
        await close()
        assert.equal(await page.getByText('上筆未加入圖卡').count(), 0)
        assert.equal(await el('.pl-fan img').count(), scope === 'default' ? 2 : 0)
        const fixed = page.getByRole('button', { name: /預覽圖卡.*已固定 2 家/ })
        assert.equal(await fixed.count(), scope === 'fixed' ? 1 : 0)
        await el('.slide-scale button').nth(2).tap()
        assert.equal(await page.getByText('上筆未加入圖卡').count(), scope === 'default' ? 0 : 1)
        if (scope === 'default') {
          assert.deepEqual(
            await el('.pl-fan > span').evaluateAll((items) => items.map((el) => el.dataset.grade)),
            ['0', '1', '2'],
          )
        } else assert.equal(await el('.pl-fan').count(), 0)
        await tap('.pl-dock .pl-main')
        await el('.sp-preview[aria-busy=false] canvas').waitFor()
        assert.match(
          await el('.sp-selection summary').innerText(),
          scope === 'subset' ? /1\/3/ : scope === 'fixed' ? /2\/3/ : /3\/3/,
        )
        assert.equal(
          (await el('.pl-canvas').getAttribute('aria-label'))!.includes(names[2]),
          scope === 'default',
        )
        await close()
        await tap('.pl-feedback .pl-link')
        assert.equal(await fixed.count(), scope === 'fixed' ? 1 : 0)
        if (scope !== 'default') {
          await tap('.pl-dock .pl-main')
          await tap('.sp-selection summary')
          assert.match(
            await el('.sp-selection summary').innerText(),
            scope === 'fixed' ? /已固定 2\/2/ : /已固定 1\/2/,
          )
          await auto.tap()
          assert.equal(await auto.getAttribute('aria-checked'), 'true')
          await tap('.sp-done')
          await close()
          await el('.slide-scale button').nth(2).tap()
          assert.equal(await fixed.count(), 0)
          await tap('.pl-dock .pl-main')
          await el('.sp-preview[aria-busy=false] canvas').waitFor()
          assert.match(await el('.sp-selection summary').innerText(), /選媒體 3\/3/)
          assert.ok((await el('.pl-canvas').getAttribute('aria-label'))!.includes(names[2]))
        }
        await page.reload()
        await pending(1, 0)
      }
      const keys = el('.slide-scale button')
      const [left, right] = await keys.evaluateAll((buttons) =>
        buttons.slice(0, 2).map((button) => {
          const box = button.getBoundingClientRect()
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        }),
      )
      await page.touchscreen.tap(left.x, left.y)
      await page.touchscreen.tap(right.x, right.y)
      await pending(2, 1)
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      // Give the browser the actual event times. The test runner can be
      // descheduled for longer than the tap guard between down and up.
      const same = (await el('.slide-scale button').nth(1).boundingBox())!
      const burst = Date.now() / 1000 - 0.2
      const pointer = { x: same.x + same.width / 2, y: same.y + same.height / 2 }
      for (const clickCount of [1, 2]) {
        const timestamp = burst + 0.08 * (clickCount - 1)
        const mouse = { ...pointer, button: 'left' as const, clickCount }
        await touch.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed', timestamp })
        await touch.send('Input.dispatchMouseEvent', {
          ...mouse,
          type: 'mouseReleased',
          timestamp: timestamp + 0.04,
        })
      }
      await pending(2, 1)
      // A double tap may straddle the transition. A deliberate later tap still works.
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        timestamp: burst + 0.16,
        touchPoints: [pointer],
      })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        timestamp: burst + 0.18,
        touchPoints: [],
      })
      await pending(2, 1)
      await page.waitForTimeout(450)
      await el('.slide-scale button').nth(1).tap()
      await pending(3, 2)
      // Use input times, not runner delays. Ignore a second tap 35 ms later,
      // without postponing a deliberate undo just outside the 165 ms guard.
      await page.waitForTimeout(300)
      const undoOrigin = Date.now() / 1000 - 0.25
      for (const elapsed of [0, 0.035, 0.18]) {
        const box = (await el('.pl-feedback .pl-link').boundingBox())!
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          timestamp: undoOrigin + elapsed,
          touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          timestamp: undoOrigin + elapsed + 0.02,
          touchPoints: [],
        })
        if (elapsed < 0.18) await pending(2, 1)
        else await pending(1, 0)
      }
      await el('.slide-scale button').nth(2).tap()
      await pending(2, 1)
      await tap('.pl-progress')
      await tap('dialog .pl-pick')
      await page.getByText('清除此答', { exact: true }).tap()
      await pending(1, 0)
      const beforeUndo = (await el('.pl-feedback .pl-link').boundingBox())!
      // A restored answer has only one removal action. A second tap in
      // the burst must not remove it, but an intentional later tap can.
      const restoredAt = Date.now() / 1000 - 0.25
      for (const elapsed of [0, 0.035, 0.15]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          timestamp: restoredAt + elapsed,
          touchPoints: [{ x: beforeUndo.x + beforeUndo.width / 2, y: beforeUndo.y + beforeUndo.height / 2 }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          timestamp: restoredAt + elapsed + 0.02,
          touchPoints: [],
        })
        if (elapsed < 0.15) {
          assert.equal(await selected(), '多方並陳 · 呈現不同立場')
          assert.equal(await el('.pl-clear').count(), 0)
          assert.equal(await el('.pl-feedback .pl-link').innerText(), '撤掉此答')
        }
      }
      await pending(1, 0)
      assert.equal(await el('dialog').count(), 0)
      await page.reload()
      await el('.slide-card').waitFor()
    }
    await tap('.pl-progress')
    const searchBox = page.getByRole('searchbox')
    const top = (await searchBox.boundingBox())!.y
    await searchBox.fill('TVBS')
    assert.ok((await el('dialog .pl-pick').count()) > 0)
    assert.equal((await searchBox.boundingBox())!.y, top)
    for (const query of ['ＴＶＢＳ新聞', '聯合報', '中央通訊社', '臺視']) {
      await searchBox.fill(query)
      assert.ok((await el('dialog .pl-pick').count()) > 0, query)
    }
    await close()
    await tap('.slide-news')
    // Only one reference set is suggested. Broad queries are fallbacks,
    // not a second feed of entertainment and unrelated headlines.
    assert.equal(await el('.pl-feed button').count(), 0)
    const source = await el('.pl-source-note').innerText()
    assert.match(source, /「(?:立院|立委|政治)」相關|近期報導/)
    assert.doesNotMatch(source, /預設「|搜尋「/)
    assert.ok(await el('dialog').evaluate((d) => d.scrollTop === 0))
    if (await el('dialog .pl-article').count()) {
      assert.equal(await el('.pl-news').evaluate((e) => e.scrollTop), 0)
      const footer = (await el('.pl-foot').boundingBox())!
      const scroll = (await el('.pl-news').boundingBox())!
      assert.ok(scroll.y + scroll.height <= footer.y + 1)
      const summary = await el('.pl-sort').innerText()
      assert.match(summary, /取得/)
      assert.match(summary, /報導期間 \d{2}\/\d{2}–\d{2}\/\d{2}/)
      const total = await el('.pl-stories .pl-article').count()
      assert.ok(total <= 3)
      assert.ok(!summary.includes(' 篇'))
      assert.ok(source.includes('列出 ' + total + ' 篇'))
      assert.equal(await el('.pl-stories h2').count(), 0)
      assert.equal(await el('.pl-stories details').count(), 0)
      const presetTerm = await el('.pl-find input').inputValue()
      if (presetTerm) {
        assert.ok(source.includes('「' + presetTerm + '」相關'))
        assert.ok((await el('.pl-search-news').textContent())?.includes('預設搜尋「' + presetTerm + '」'))
        const matches = (await el('.pl-article').allInnerTexts()).map((line) => line.includes(presetTerm))
        assert.deepEqual(matches, [...matches].sort().reverse(), 'Direct headline matches should come first')
      }
      const search = (await el('.pl-search-news summary').boundingBox())!
      assert.ok(
        search.width >= 44 && search.height >= 44 && search.y + search.height <= page.viewportSize()!.height,
      )
      const top = (await el('.pl-head').boundingBox())!
      const story = (await el('dialog .pl-article').first().boundingBox())!
      assert.ok(story.y >= top.y + top.height && story.y < page.viewportSize()!.height)
    }
    await tap('.pl-search-news summary')
    await el('.pl-find input:focus').waitFor()
    await tap('.pl-search-news summary')
    await close()
    assert.equal(await el('.slide-headline, .pl-article').count(), 0)
    await news('.slide-news')
    await pending(1, 0)
    if (width === 390) {
      await el('.slide-news').press('Enter')
      await page.keyboard.press('ArrowLeft')
      assert.equal(await el('.slide-stamp').count(), 0)
      const searchSummary = el('.pl-search-news summary')
      await searchSummary.press('Enter')
      await el('.pl-find input:focus').waitFor()
      await el('.pl-find input').fill('國會')
      await page.keyboard.press('Escape')
      assert.ok(await searchSummary.evaluate((e) => e === document.activeElement))
      assert.equal(await el('.pl-search-news[open]').count(), 0)
      assert.equal(await el('.pl-find input').inputValue(), '國會')
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
      for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowDown']) {
        await page.keyboard.press(key)
        assert.match(await el('.slide-stamp').innerText(), key === 'ArrowDown' ? /稍偏綠/ : /稍偏藍/)
        await page.keyboard.press('Escape')
        assert.equal(await el('.slide-stamp').count(), 0)
        await page.keyboard.press('Enter')
        await page.keyboard.press('Space')
        await pending(1, 0)
      }
      await page.keyboard.press('ArrowLeft')
      assert.equal(await el('.slide-scale [aria-checked=true]').count(), 0)
      assert.match(await el('.slide-stamp').innerText(), /稍偏藍.*Enter/)
      await page.keyboard.press('Enter')
      await pending(2, 1)
      const expectScale = async () =>
        assert.ok(await el('.slide-scale').evaluate((e) => e === document.activeElement))
      await expectScale()
      assert.match(await el('.slide-scope').innerText(), /1 到 5 預選.*Enter 確認/)
      await page.keyboard.press('Enter')
      await page.keyboard.press('Space')
      await pending(2, 1)
      assert.match(await el('.slide-scope').innerText(), /1 到 5 預選.*Enter 確認/)
      await page.keyboard.press('Tab')
      await el('.slide-scale button:nth-child(3):focus').waitFor()
      await pending(2, 1)
      const expectFocus = async (index: number) =>
        assert.ok(
          await el('.slide-scale button')
            .nth(index)
            .evaluate((e) => e === document.activeElement),
        )
      await el('.pl-edit').press('Enter')
      await expectFocus(1)
      const original = (await el('.slide-scale button').nth(1).boundingBox())!
      const gripAtEdit = (await el('.slide-thumb').boundingBox())!
      const originX = original.x + original.width / 2
      assert.ok(Math.abs(gripAtEdit.x + gripAtEdit.width / 2 - originX) <= 1)
      // A 20px drift from the edge of a saved thumb is not a new answer.
      for (const [step, x] of [originX - 23, originX - 43].entries()) {
        await touch.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y: gripAtEdit.y + gripAtEdit.height / 2 }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      assert.equal(await selected(), '稍偏藍')
      for (const [step, x] of [originX, originX - original.width, originX].entries()) {
        await touch.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y: gripAtEdit.y + gripAtEdit.height / 2 }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      assert.equal(await selected(), '稍偏藍')
      // A one-step swipe above the visible rail starts from the saved answer.
      const edgeY = (await el('.slide-grip').boundingBox())!.y
      for (const offset of [-9, -7, -1]) {
        for (const [step, x] of [originX, originX + original.width / 2, originX + original.width].entries()) {
          await touch.send('Input.dispatchTouchEvent', {
            type: step ? 'touchMove' : 'touchStart',
            touchPoints: [{ x, y: edgeY + offset - step * 20 }],
          })
        }
        await el('.slide-stamp').filter({ hasText: '多方並陳' }).waitFor()
        await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
        assert.equal(await selected(), '稍偏藍')
      }
      // In edit mode the thumb starts on the saved answer. Dragging it
      // all the way to the middle is an explicit change to the middle.
      for (const [step, x] of [originX, originX + original.width / 2, originX + original.width].entries()) {
        await touch.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y: gripAtEdit.y + gripAtEdit.height / 2 }],
        })
      }
      await el('.slide-stamp').filter({ hasText: '多方並陳' }).waitFor()
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      assert.equal(await el('.pl-last b').innerText(), '多方並陳')
      await expectScale()
      await tap('.pl-feedback .pl-link')
      await expectScale()
      assert.equal(await selected(), '稍偏藍')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
      await expectScale()
      await el('.pl-edit').press('Enter')
      await expectFocus(2)
      assert.equal(await el('.pl-back').innerText(), '保留原答')
      assert.equal(await el('.pl-feedback .pl-link').count(), 0)
      await el('.pl-back').press('Enter')
      await el('.pl-feedback .pl-link').press('Enter')
      await expectFocus(1)
      const restored = el('.pl-dock [role=status]')
      assert.equal(await restored.textContent(), names[0] + '，已回到稍偏藍')
      assert.equal(await restored.locator('button').count(), 0)
      const removeRestored = el('.pl-feedback .pl-link')
      assert.equal(await el('.pl-clear').count(), 0)
      assert.equal(await removeRestored.innerText(), '撤掉此答')
      assert.equal(await removeRestored.getAttribute('aria-label'), '撤掉此答，' + names[0] + '，稍偏藍')
      await el('.pl-progress').press('Enter')
      await el('dialog .pl-pick').first().press('Enter')
      await expectFocus(1)
      await el('.pl-back').press('Enter')
      await expectScale()
      await el('.pl-feedback .pl-link').press('Enter')
      await pending(1, 0)
      await expectScale()
      await page.keyboard.press('Tab')
      await expectFocus(2)
      // A deliberate drag back to the starting key cancels, unlike a tap.
      const mid = (await el('.slide-scale button').nth(2).boundingBox())!
      const x = mid.x + mid.width / 2,
        y = mid.y + mid.height / 2
      for (const offset of [0, 90, 2]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: offset ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: x + offset, y }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await pending(1, 0)
      const grip = (await el('.slide-grip').boundingBox())!
      const trackTap = (fraction: number) =>
        page.touchscreen.tap(grip.x + grip.width * fraction, grip.y + grip.height / 2)
      for (const sign of [-1, 1]) {
        await trackTap(0.5 + (sign * 45) / grip.width)
        await pending(1, 0)
        for (const distance of [65, 140]) {
          await el('.slide-scale button')
            .nth(sign > 0 ? 0 : 4)
            .press('Enter')
          await el('.pl-edit').press('Enter')
          const original = await selected()
          const centre = (await el('.slide-card').boundingBox())!
          for (const offset of [0, sign * distance, 1]) {
            await touch.send('Input.dispatchTouchEvent', {
              type: offset ? 'touchMove' : 'touchStart',
              touchPoints: [{ x: centre.x + centre.width / 2 + offset, y: centre.y + centre.height / 2 }],
            })
          }
          await el('.slide-stamp').filter({ hasText: '放開取消' }).waitFor()
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          assert.equal(await selected(), original)
          await drag('.slide-card', sign * distance)
          assert.equal(
            await el('.pl-last b').innerText(),
            (distance === 65 ? '稍偏' : '明顯偏') + (sign > 0 ? '綠' : '藍'),
          )
          await el('.pl-feedback .pl-link').press('Enter')
          await el('.pl-back').press('Enter')
          await el('.pl-feedback .pl-link').press('Enter')
          await pending(1, 0)
        }
      }
      await trackTap(0.97)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '明顯偏綠')
      await tap('.pl-feedback .pl-link')
      await trackTap(0.25)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '稍偏藍')
      await tap('.pl-feedback .pl-link')
      // Tapping the blank grip is exploratory, the centre key is explicit.
      await trackTap(0.5)
      await pending(1, 0)
      assert.match(await el('.slide-scope').innerText(), /左右滑/)
      await el('.slide-scale button').nth(2).tap()
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '多方並陳')
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      // The outer halves of both endpoint dots must be selectable too.
      assert.ok(await el('.slide-thumb').isVisible())
      await trackTap(1 + 12 / grip.width)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '明顯偏綠')
      await tap('.pl-feedback .pl-link')
      await trackTap(-12 / grip.width)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '明顯偏藍')
      await el('.pl-edit').press('Enter')
      const cardBox = (await el('.slide-card').boundingBox())!
      for (const fraction of [0.5, 0.99]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: fraction === 0.5 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x: cardBox.x + cardBox.width * fraction, y: cardBox.y + cardBox.height / 2 }],
        })
      }
      await el('.slide-stamp').filter({ hasText: '明顯偏綠' }).waitFor()
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      await trackTap(0.5)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '多方並陳')
      await tap('.pl-feedback .pl-link')
      await el('.pl-back').press('Enter')
      await el('.pl-feedback .pl-link').press('Enter')
      await pending(1, 0)
      // A one-pixel threshold crossing must not make the thumb jump across the quiet zone.
      const thumb = el('.slide-thumb')
      const cx = grip.x + grip.width / 2
      for (const dx of [0, 25, 35, 36, 40, 35]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: dx ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: cx + dx, y: grip.y + grip.height / 2 }],
        })
        if (!dx) continue
        await page.evaluate(
          () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        )
        const pos = (await thumb.boundingBox())!
        assert.ok(Math.abs(pos.x + pos.width / 2 - cx - dx) <= 1)
        assert.equal(await el('.slide-stamp').innerText(), dx >= 40 ? '稍偏綠' : '放開取消')
        const badge = (await el('.slide-stamp').boundingBox())!
        assert.ok(Math.abs(grip.y - badge.y - badge.height) <= 12)
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await pending(1, 0)
      // An off-centre thumb landing on the inner tick should match the key below.
      for (const offset of [25, 35, grip.width / 4]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: offset === 25 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x: grip.x + grip.width / 2 + offset, y: grip.y + grip.height / 2 }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '稍偏綠')
      await tap('.pl-feedback .pl-link')
      const logo = (await el('.slide-wordmark').boundingBox())!
      // From the centre, swiping the logo and sliding the thumb must
      // show the same preview and cancellation at the same distance.
      for (const dx of [0, 25, 35, 36, 40, 35]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: dx ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: cx + dx, y: logo.y + logo.height / 2 }],
        })
        if (!dx) continue
        await el('.slide-stamp')
          .filter({ hasText: dx < 40 ? '放開取消' : '稍偏綠' })
          .waitFor()
        const pos = (await thumb.boundingBox())!
        assert.equal(pos.x + pos.width / 2 - cx < grip.width / 8, dx < 40)
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await pending(1, 0)
      assert.equal(await el('.slide-scope').innerText(), '再滑遠一點，或直接點選')
      // A quick horizontal fling followed immediately by undo must not lose that tap.
      for (const dx of [0, 34, 72, 127])
        await touch.send('Input.dispatchTouchEvent', {
          type: dx ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: width / 2 + dx, y: logo.y + logo.height / 2 }],
        })
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await pending(2, 1)
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      // Keep small nudges quiet on both the thumb and the logo.
      const range = (await el('.slide-scale').boundingBox())!.width
      for (const place of ['.slide-wordmark', '.slide-grip']) {
        await drag(place, 35)
        await pending(1, 0)
        await drag(place, -46)
        await pending(2, 1)
        assert.equal(await el('.pl-last b').textContent(), '稍偏藍')
        await tap('.pl-feedback .pl-link')
        await pending(1, 0)
        await drag(place, range * 0.31)
        await pending(2, 1)
        assert.equal(await el('.pl-last b').textContent(), '明顯偏綠')
        await tap('.pl-feedback .pl-link')
        await pending(1, 0)
      }
      // Holding the thumb 20px to the right must not reduce a 60px left
      // drag to 40px, or let a 31px right drag answer the question.
      await drag('.slide-grip', 31, 20)
      await pending(1, 0)
      await drag('.slide-grip', -60, 20)
      await pending(2, 1)
      assert.equal(await el('.pl-last b').textContent(), '稍偏藍')
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      await drag('.slide-play h1', -69)
      await pending(2, 1)
      assert.match(await el('.pl-feedback').innerText(), /稍偏藍/)
      await tap('.pl-feedback .pl-link')
      await pending(1, 0)
      await drag('.slide-card', 66)
      await pending(2, 1)
      assert.match(await el('.pl-feedback').innerText(), /稍偏綠/)
      await tap('.pl-feedback .pl-link')
    }
    await news('.slide-news')
    await drag('.slide-news', 78)
    assert.equal(await el('dialog').count(), 0)
    await tap('.slide-deck')
    await pending(1, 0)
    assert.equal(await el('.pl-dock .pl-main').count(), 0)
    assert.equal(await el('.slide-scale b').count(), 5)
    for (const drift of [10, -20, 38, -39]) {
      await drag('.slide-card', drift)
      await pending(1, 0)
    }
    const firstOutlet = await el('.slide-card strong').innerText()
    await drag('.slide-card', -width * 0.36)
    assert.equal(await el('.slide-scale:focus').evaluate((e) => getComputedStyle(e).outlineStyle), 'none')
    await page.keyboard.press('ArrowRight')
    assert.notEqual(
      await el('.slide-scale button:focus').evaluate((e) => getComputedStyle(e).outlineStyle),
      'none',
    )
    await page.keyboard.press('Escape')
    assert.notEqual(await el('.slide-scale:focus').evaluate((e) => getComputedStyle(e).outlineStyle), 'none')
    assert.equal(await el('.pl-last span').getAttribute('title'), firstOutlet)
    assert.equal(await el('.pl-last b').textContent(), '明顯偏藍')
    assert.equal(await el('.pl-dock .pl-main').isEnabled(), true)
    await pending(2, 1)
    await tap('.pl-dock .pl-link')
    await pending(1, 0)
    await drag('.slide-scale button:nth-child(3)', '.slide-scale button:first-child')
    await pending(2, 1)
    await tap('.slide-actions button:last-child')
    await pending(3, 1)
    assert.equal(await el('.pl-feedback .pl-link').getAttribute('aria-label'), '撤銷，' + names[1] + '，略過')
    assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /略過 1/)
    await tap('.pl-dock .pl-link')
    await pending(2, 1)
    assert.match(await el('.pl-feedback .pl-link').innerText(), /再撤一步/)
    assert.equal(
      await el('.pl-feedback .pl-link').getAttribute('aria-label'),
      '再撤一步，' + firstOutlet + '，明顯偏藍',
    )
    await el('.slide-scale button').nth(2).tap()
    await pending(3, 2)
    await tap('.pl-progress')
    await tap('dialog .pl-pick')
    assert.equal(await el('.pl-feedback .pl-link').count(), 0)
    await panel('整排拖放')
    assert.equal(await el('.sb-row').count(), 61)
    if (width === 320) {
      await page.goBack()
      await el('.slide-play').waitFor()
      assert.equal(await selected(), '明顯偏藍')
      await panel('整排拖放')
      await el('.sb-list').waitFor()
    }
    await check()
    const dock = (await el('.pl-dock').boundingBox())!
    assert.ok(Math.abs(dock.y + dock.height - page.viewportSize()!.height) <= 1)
    const row = el('.sb-row')
    assert.equal(await row.first().getAttribute('data-position'), '0')
    assert.equal(await row.nth(1).getAttribute('data-position'), '2')
    for (const slot of [row.first().locator('.sb-skip'), row.nth(2).locator('input').first()]) {
      await slot.focus()
      await page.keyboard.press('PageDown')
      await el('.sb-list:focus').waitFor()
      const scroll = await el('.sb-list').evaluate((box) => box.scrollTop)
      assert.ok(scroll > 0)
      await page.keyboard.press('Tab')
      await el('.sb-news:focus').waitFor()
      assert.equal(await el('.sb-list').evaluate((box) => box.scrollTop), scroll)
      await el('.sb-list').focus()
      await page.keyboard.press('Space')
      assert.equal(await row.first().getAttribute('data-position'), '0')
      assert.equal(await row.nth(2).getAttribute('data-position'), null)
      await el('.sb-list').evaluate((box) => (box.scrollTop = 0))
    }
    await news('.sb-news')
    await row.nth(2).scrollIntoViewIfNeeded()
    await drag('.sb-row:nth-child(3) .sb-logo', '.sb-row:nth-child(3) .sb-track label:last-of-type')
    assert.equal(await row.nth(2).getAttribute('data-position'), '4')
    await row.first().locator('input').nth(1).tap()
    await el('.sb-list').evaluate((e) => (e.scrollTop = e.scrollHeight))
    await tap('.pl-progress')
    await tap('dialog .pl-pick')
    assert.ok(await el('.sb-list').evaluate((e) => e.scrollTop === 0))
    await panel('單張滑卡')
    assert.equal(await selected(), '稍偏藍')
    await tap('.pl-dock .pl-link')
    assert.equal(await selected(), '明顯偏藍')
    await tap('.pl-progress')
    assert.equal(await el('dialog .pl-pick').count(), 61)
    const last = await el('dialog .pl-pick b').last().innerText()
    await el('dialog .pl-pick').last().tap()
    assert.equal(await el('.slide-card strong').innerText(), last)
    await el('.slide-scale button').nth(3).tap()
    await pending(4, 4) // Wrap around and skip all three previously answered cards.
    await check()
    await tap('.pl-dock .pl-main')
    await el('dialog summary').first().tap()
    await el('dialog .pl-pick').last().tap()
    const firstChoiceY = async () => (await el('.sp-selection .pl-pick').first().boundingBox())!.y
    const beforeClear = await firstChoiceY()
    await page.getByText('全部取消', { exact: true }).tap()
    assert.ok(Math.abs((await firstChoiceY()) - beforeClear) < 1)
    assert.equal(await page.getByText('下載圖片').count(), 0)
    assert.equal(await el('.pl-canvas').count(), 0)
    await page.getByText('還原選取', { exact: true }).tap()
    await el('.sp-preview[aria-busy=false] canvas').waitFor()
    assert.ok(Math.abs((await firstChoiceY()) - beforeClear) < 1)
    const done = (await el('.sp-done').boundingBox())!
    assert.ok(done.y >= 0 && done.y + done.height <= page.viewportSize()!.height + 1)
    await tap('.sp-done')
    await close()
    assert.match(await el('.pl-dock .pl-main').innerText(), /3\/4/)
    await tap('.pl-dock .pl-main')
    await el('.pl-canvas').waitFor()
    const image = el('.pl-canvas')
    const poster = await image.boundingBox()
    assert.ok(poster && poster.y >= 0 && poster.y + poster.height <= page.viewportSize()!.height)
    const downloadBox = await page.getByText('下載圖片').boundingBox()
    assert.ok(downloadBox && downloadBox.y + downloadBox.height <= page.viewportSize()!.height)
    assert.ok(!(await image.getAttribute('aria-label'))!.includes(last))
    assert.equal(await image.evaluate((e) => (e as HTMLCanvasElement).width), 1200)
    const background = () =>
      image.evaluate((el) =>
        Array.from((el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 1, 1).data),
      )
    const entry = (await el('.sp-settings > summary').boundingBox())!
    assert.ok(entry.y + entry.height <= page.viewportSize()!.height + 1)
    const settings = () => tap('.sp-settings > summary')
    await settings()
    await el('.sp-settings[open]').waitFor()
    await page.waitForFunction(() => {
      const settings = document.querySelector('.sp-settings[open]')!
      const top = document.querySelector('dialog .pl-head')!.getBoundingClientRect().bottom
      const last = settings.querySelector('.sp-data > summary')!.getBoundingClientRect()
      const picture = document.querySelector('.sp-frame canvas')!.getBoundingClientRect()
      return (
        picture.top >= top - 1 &&
        settings.getBoundingClientRect().top >= top - 1 &&
        last.bottom <= innerHeight
      )
    })
    for (const band of ['明顯偏藍', '稍偏藍', '多元', '稍偏綠', '明顯偏綠']) {
      assert.ok((await image.getAttribute('aria-label'))!.includes(band + '，網站 '))
    }
    const themes = el('.sp-mode .pl-themes button')
    const initial = width === 430 ? 1 : 0
    assert.equal(await themes.nth(initial).getAttribute('aria-pressed'), 'true')
    const originalColor = await background()
    await themes.nth(1 - initial).tap()
    await el('.sp-preview[aria-busy=false] .pl-canvas').waitFor()
    assert.notDeepEqual(await background(), originalColor)
    assert.ok(!(await image.getAttribute('aria-label'))!.includes(last))
    await check()
    const mark = el('.sp-choice button').first()
    const markCount = el('.sp-choice button')
    const rendered = () => el('.sp-preview[aria-busy=false] .pl-canvas').waitFor()
    const full = page.getByRole('button', { name: '全名', exact: true })
    const compact = page.getByRole('button', { name: '圖示', exact: true })
    const snapshot = () => image.evaluate((e) => (e as HTMLCanvasElement).toDataURL())
    await rendered()
    assert.equal(await markCount.count(), 3)
    assert.equal(await full.getAttribute('aria-pressed'), 'true')
    const data = await image.getAttribute('aria-label')
    assert.ok(data && data.startsWith('匿名。我眼中的媒體。'))
    assert.doesNotMatch(data, /個人觀察，非媒體立場定論|哪一家跟我看法最不同|\d{4}\/\d{2}\/\d{2}/)
    assert.match(data, /換你標註，lean\.comeout\.tw/)
    assert.equal(await el('.sp-preview a').count(), 0)
    const sign = page.getByRole('button', { name: '署名', exact: true })
    const anonymous = page.getByRole('button', { name: '匿名', exact: true })
    const signature = el('.sp-author input')
    const unsigned = await snapshot()
    await tap('.sp-selection summary')
    await sign.tap()
    assert.equal(await el('.sp-selection[open]').count(), 0)
    assert.ok(
      await signature.evaluate(
        (e) => e === document.activeElement && e.getBoundingClientRect().bottom <= innerHeight,
      ),
    )
    assert.ok(
      await signature.evaluate((input) => {
        const hint = document.getElementById(input.getAttribute('aria-describedby')!)!
        const focus = getComputedStyle(input)
        return (
          hint.getBoundingClientRect().top - input.getBoundingClientRect().bottom >=
          parseFloat(focus.outlineOffset) + parseFloat(focus.outlineWidth) + 3
        )
      }),
    )
    await signature.fill('@lean_test')
    await page.keyboard.press('Tab')
    await page.getByRole('button', { name: '下載圖片' }).and(el(':focus')).waitFor()
    await rendered()
    assert.ok((await image.getAttribute('aria-label'))?.startsWith('@lean_test。'))
    assert.ok((await snapshot()) !== unsigned)
    assert.equal(await el('.sp-author button').count(), 0)
    await close()
    assert.match(await el('.pl-head button').first().innerText(), /確認離開/)
    assert.equal(await el('.pl-caption').innerText(), '離開將清除署名')
    assert.equal(await signature.inputValue(), '@lean_test')
    if (width === 390) {
      const exportSigned = async () => {
        const save = page.waitForEvent('download')
        await page.getByText('下載圖片').tap()
        assert.equal(await (await save).failure(), null)
        assert.equal(await signature.getAttribute('data-exported'), 'true')
      }
      await exportSigned()
      await signature.fill('@lean_edited')
      await rendered()
      await close()
      assert.equal(await el('.pl-caption').innerText(), '離開將清除署名')
      await exportSigned()
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
      await tap('.pl-dock .pl-main')
      await rendered()
      assert.equal(await anonymous.getAttribute('aria-pressed'), 'true')
      await settings()
    }
    await anonymous.tap()
    await rendered()
    assert.equal(await image.getAttribute('aria-label'), data)
    assert.ok((await snapshot()) === unsigned)
    if (width === 390) {
      await sign.tap()
      // Capture native share locally, without opening any real share sheet.
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { value: () => true })
        Object.defineProperty(navigator, 'share', {
          value: async (payload: ShareData) => {
            document.body.dataset.shared = JSON.stringify([payload.url, payload.files?.[0].type])
          },
        })
      })
      await signature.fill('很長的暱稱'.repeat(4))
      await rendered()
      await page.keyboard.press('Escape')
      assert.equal(await signature.inputValue(), '很長的暱稱'.repeat(4))
      await el('.pl-resume:focus').waitFor()
      assert.match(await el('.pl-caption').innerText(), /離開將清除/)
      assert.equal(await signature.inputValue(), '很長的暱稱'.repeat(4))
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
      await tap('.pl-dock .pl-main')
      await rendered()
      await settings()
      assert.equal(await anonymous.getAttribute('aria-pressed'), 'true')
      assert.ok((await snapshot()) === unsigned)
      assert.ok(await page.getByRole('button', { name: '複製邀請連結' }).isVisible())
      await page.getByText('分享圖片').tap()
      await page.waitForFunction(() => !!document.body.dataset.shared)
      assert.equal(
        await el('body').getAttribute('data-shared'),
        JSON.stringify(['https://lean.comeout.tw/#readers', 'image/png']),
      )
    }
    const dimensions = () =>
      image.evaluate((e) => {
        const canvas = e as HTMLCanvasElement
        return [canvas.width, canvas.height]
      })
    const format = async (index: number) => {
      await el('.sp-formats button').nth(index).tap()
      await rendered()
      assert.equal(await image.getAttribute('aria-label'), data)
      await check()
    }
    assert.deepEqual(await dimensions(), [1200, 1500])
    await format(1)
    assert.deepEqual(await dimensions(), [1080, 1920])
    const beforeInspect = await snapshot()
    await image.tap()
    await el('.sp-enlarged').waitFor()
    await page.keyboard.press('Escape')
    await el('.sp-enlarged').waitFor({ state: 'detached' })
    assert.ok((await snapshot()) === beforeInspect)
    await tap('.sp-logos summary')
    await mark.tap()
    await rendered()
    assert.ok(
      await el('.sp-inspect').evaluate((button) => {
        const r = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
    await tap('.sp-inspect')
    await el('.sp-pan canvas').waitFor()
    await page.keyboard.press('Escape')
    await el('.sp-enlarged').waitFor({ state: 'detached' })
    await el('.sp-inspect:focus').waitFor()
    assert.equal(await mark.getAttribute('aria-pressed'), 'false')
    await full.tap()
    await rendered()
    await format(2)
    assert.deepEqual(await dimensions(), [1200, 1152])
    // The first band contains SETN alone. Compare both gutters and the gaps
    // between letters with the same scanline outside the logo. Empty output
    // must fail too. The compact icon has an opaque background of its own.
    const hasNoPlate = (wordmark: boolean) =>
      image.evaluate(
        (e, wordmark) => {
          const ctx = (e as HTMLCanvasElement).getContext('2d')!
          const row = ctx.getImageData(0, wordmark ? 334 : 343, 1200, 1)
          const pixels = new Uint32Array(row.data.buffer)
          const band = pixels[270]
          const inset = wordmark ? 300 : 546
          if (pixels[inset] !== band || pixels[1200 - inset] !== band) return false
          const inside = pixels.slice(inset + 8, 1200 - inset - 8)
          const ink = inside.filter((pixel) => pixel !== band).length
          return ink > inside.length / 4 && (!wordmark || ink < inside.length * 0.9)
        },
        wordmark,
      )
    assert.ok(await hasNoPlate(true))
    const original = await snapshot()
    await compact.tap()
    await rendered()
    assert.equal(await el('.sp-choice button[aria-pressed=true]').count(), 0)
    assert.ok((await snapshot()) !== original)
    assert.ok(await hasNoPlate(false))
    await mark.tap()
    await rendered()
    assert.equal(await el('.sp-choice button[aria-pressed=true]').count(), 1)
    assert.equal(await compact.getAttribute('aria-pressed'), 'false')
    assert.equal(await full.getAttribute('aria-pressed'), 'false')
    assert.equal(await image.getAttribute('aria-label'), data)
    const mixed = await snapshot()
    await close()
    await tap('.pl-dock .pl-main')
    await rendered()
    await settings()
    assert.ok((await snapshot()) === mixed)
    await full.tap()
    await rendered()
    assert.ok((await snapshot()) === original)
    const before = await image.evaluate((e) => (e as HTMLCanvasElement).toDataURL().length)
    await tap('.sp-mode input')
    await rendered()
    assert.notEqual(await image.evaluate((e) => (e as HTMLCanvasElement).toDataURL().length), before)
    await close()
    await tap('.pl-dock .pl-main')
    await image.waitFor()
    await settings()
    assert.equal(await el('.sp-mode input').isChecked(), false)
    assert.equal(await themes.nth(1 - initial).getAttribute('aria-pressed'), 'true')
    assert.notDeepEqual(await background(), originalColor)
    await tap('.sp-mode input')
    await rendered()
    await tap('.sp-friends summary')
    await el('dialog[aria-label=比對文字卡]').waitFor()
    assert.ok(await el('#sp-copy').isHidden())
    await tap('.sp-manual')
    assert.ok(await el('textarea[readonly]').evaluate((e) => e.scrollHeight <= e.clientHeight + 1))
    const card = await el('textarea[readonly]').inputValue()
    assert.ok(!card.includes(last))
    assert.ok(card.includes('明顯偏藍') && card.includes('多方並陳') && card.includes('明顯偏綠'))
    await el('textarea:not([readonly])').fill(card)
    assert.equal(await el('.sp-pair').count(), 4)
    assert.ok(await el('#sp-copy').isHidden())
    await el('.pl-head .friend-close').press('Enter')
    await el('.pl-head .friend-close[data-confirm=true]').press('Enter')
    await el('dialog').waitFor({ state: 'detached' })
    await tap('.pl-dock .pl-main')
    await rendered()
    await tap('.sp-friends summary')
    assert.equal(await el('#sp-pasted').inputValue(), '')
    await el('#sp-pasted').fill(card)
    await tap('.sp-back-card')
    await el('.sp-back-compare').waitFor()
    assert.ok(await el('.sp-friends:not([open])').isHidden())
    const settingsAt = await el('.sp-settings > summary').boundingBox()
    await page.touchscreen.tap(width / 2, 8)
    await el('.pl-resume[data-confirm=true]').waitFor()
    assert.match(await el('.pl-resume').innerText(), /確認離開/)
    assert.deepEqual(await el('.sp-settings > summary').boundingBox(), settingsAt)
    assert.equal(await el('.pl-caption').innerText(), '離開將清除比對文字')
    assert.equal(await el('#sp-pasted').inputValue(), card)
    await settings()
    await format(0)
    const expected = await snapshot()
    const save = page.waitForEvent('download')
    await page.getByText('下載圖片').tap()
    const download = await save
    assert.equal(await download.failure(), null)
    assert.ok(
      expected === 'data:image/png;base64,' + (await readFile(await download.path())).toString('base64'),
    )
    assert.match(download.suggestedFilename(), /\.png$/)
    assert.equal(await el('#sp-pasted').inputValue(), card)
    assert.equal(await el('.pl-caption').innerText(), '續填保留朋友卡')
    await tap('.pl-resume')
    await el('dialog').waitFor({ state: 'detached' })
    await el('.pl-dock .pl-main').focus()
    await page.keyboard.press('Enter')
    await rendered()
    await el('.sp-selection summary').press('Enter')
    await el('.sp-selection[open]').waitFor()
    await page.keyboard.press('Escape')
    await el('.sp-selection:not([open])').waitFor()
    assert.ok(await el('.sp-selection summary').evaluate((e) => e === document.activeElement))
    await page.keyboard.press('Escape')
    await el('dialog').waitFor({ state: 'detached' })
    assert.ok(await el('.pl-dock .pl-main').evaluate((e) => e === document.activeElement))
    await page.reload()
    await el('.slide-card').waitFor()
    await pending(1, 0)
    if (width === 320) {
      for (let i = 0; i < 7; i++) {
        if (i) await page.waitForTimeout(230) // Beyond the cross-card tap guard.
        await el('.slide-scale button')
          .nth(i % 5)
          .tap()
        await pending(i + 2, i + 1)
      }
      await tap('.pl-dock .pl-main')
      await rendered()
      await tap('.sp-selection summary')
      assert.ok(
        await el('.sp-selection .sp-select').evaluate((list) => list.scrollHeight <= list.clientHeight),
      )
      await page.getByText('前 3 家', { exact: true }).tap()
      await rendered()
      await page.getByText('全部取消').tap()
      await close()
      await tap('.pl-dock .pl-main')
      await page.getByText('還原選取').tap()
      await rendered()
      assert.equal(await el('.sp-select .pl-pick[aria-pressed=true]').count(), 3)
      const thumb = (await image.boundingBox())!
      const heading = (await el('.pl-head').first().boundingBox())!
      const controls = (await el('.sp-selection summary').boundingBox())!
      assert.ok(thumb.y >= heading.y + heading.height && thumb.y + thumb.height <= controls.y)
      await tap('.sp-zoom')
      assert.equal(
        await el('.sp-enlarged canvas').getAttribute('aria-label'),
        await image.getAttribute('aria-label'),
      )
      assert.equal(
        await el('.sp-enlarged canvas').evaluate((e) => (e as HTMLCanvasElement).toDataURL()),
        await snapshot(),
      )
      const fit = (await el('.sp-enlarged canvas').boundingBox())!
      assert.ok(fit.x >= 0 && fit.x + fit.width <= width && fit.y + fit.height <= 580)
      await tap('.sp-scale')
      const zoom = (await el('.sp-enlarged canvas').boundingBox())!
      assert.ok(Math.abs(zoom.width - fit.width * 2) <= 1)
      const area = el('.sp-pan')
      assert.ok(await area.evaluate((pan) => document.activeElement === pan))
      const left = await area.evaluate((pan) => pan.scrollLeft)
      const box = (await area.boundingBox())!
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.75 - 80, box.y + box.height / 2, { steps: 6 })
      await page.mouse.up()
      assert.equal(await area.getAttribute('data-zoom'), 'true')
      assert.ok((await area.evaluate((pan) => pan.scrollLeft)) > left + 65)
      await tap('.sp-pan canvas')
      assert.equal(await area.getAttribute('data-zoom'), 'false')
      await page.keyboard.press('Escape')
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      assert.ok(await el('.sp-selection[open]').isVisible())
      const beforeNew = await snapshot()
      await close()
      await el('.slide-scale button').nth(3).tap()
      await pending(9, 8)
      await page.waitForTimeout(230)
      await el('.slide-scale button').nth(4).tap()
      await pending(10, 9)
      assert.equal(await el('.pl-share-note').innerText(), '2 家新答未加入')
      await tap('.pl-edit')
      await el('.slide-scale button').nth(1).tap()
      await tap('.pl-feedback .pl-link')
      assert.equal(await selected(), '明顯偏綠')
      await tap('.pl-back')
      await pending(10, 9)
      assert.equal(await el('.pl-share-note').innerText(), '2 家新答未加入')
      await tap('.pl-dock .pl-main')
      await rendered()
      assert.ok(beforeNew === (await snapshot()))
      await tap('.sp-zoom')
      assert.equal(await el('.sp-pan').getAttribute('data-zoom'), 'false')
      await tap('.sp-scale')
      assert.equal(await el('.sp-pan').getAttribute('data-zoom'), 'true')
      assert.ok(await el('.sp-pan').evaluate((pan) => Math.abs(pan.scrollWidth - pan.clientWidth * 2) <= 1))
      await page.keyboard.press('Escape')
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      const resume = (await el('.pl-head .pl-resume').boundingBox())!
      assert.ok(resume.y >= 0 && resume.y + resume.height <= page.viewportSize()!.height)
      await tap('.sp-recent')
      await rendered()
      assert.match(await el('.sp-selection summary').innerText(), /5\/9/)
      const updated = await image.getAttribute('aria-label')
      for (let i = 0; i < 9; i++) assert.equal(updated?.includes(names[i]), i < 3 || i >= 7)
      await tap('.sp-recent')
      await rendered()
      assert.ok(beforeNew === (await snapshot()))
      // After replacing a cleared selection, removing the sole selected
      // answer must not offer to bring back previously excluded outlets.
      await tap('.sp-selection summary')
      await page.getByText('全部取消').tap()
      await el('.sp-selection .pl-pick').nth(8).tap()
      await tap('.sp-done')
      await close()
      for (const action of ['.slide-actions button:last-child', '.pl-clear']) {
        await tap('.pl-edit')
        await tap(action)
        await tap('.pl-dock .pl-main')
        assert.equal(await el('.sp-selection .pl-pick[aria-pressed=true]').count(), 0)
        assert.equal(await page.getByText('還原選取').count(), 0)
        assert.equal(await page.getByText('下載圖片').count(), 0)
        await close()
        await tap('.pl-feedback .pl-link')
        assert.equal(await selected(), '明顯偏綠')
        await tap('.pl-back')
        await pending(10, 9)
        await tap('.pl-dock .pl-main')
        assert.match(await el('.sp-selection summary').innerText(), /1\/9/)
        await close()
      }
      await tap('.pl-edit')
      await tap('.pl-clear')
      await el('.slide-scale button').nth(2).tap()
      assert.equal(await el('.pl-share-note').innerText(), '上筆未加入圖卡')
      await tap('.pl-dock .pl-main')
      assert.match(await el('.sp-selection summary').innerText(), /0\/9/)
      assert.equal(await page.getByText('下載圖片').count(), 0)
      // Re-answering a cleared selection gives a named opt-in. Clearing
      // a previously unselected outlet must not enlist it in that action.
      await el('.sp-selection .pl-pick').first().tap()
      await el('.sp-selection .pl-pick').nth(8).tap()
      await tap('.sp-done')
      await rendered()
      const selectedPair = await snapshot()
      await close()
      for (const index of [1, 8]) {
        if (index === 8) {
          // A fresh answer competes with a re-answer. Only the last
          // re-entered selection should be added by its named shortcut.
          await tap('.pl-progress')
          await el('dialog .pl-pick').nth(9).tap()
          await el('.slide-scale button').first().tap()
        }
        await tap('.pl-progress')
        await el('dialog .pl-pick').nth(index).tap()
        const label = await selected()
        assert.equal(await el('.pl-clear').innerText(), index === 8 ? '清除並移出圖卡' : '清除此答')
        assert.equal(
          await el('.slide-actions button:last-child').innerText(),
          index === 8 ? '略過並移出' : '改為略過',
        )
        await tap('.pl-clear')
        await el('.slide-scale button[title="' + label + '"]').tap()
        await tap('.pl-dock .pl-main')
        await rendered()
        if (index === 1) {
          assert.equal(await el('.sp-recent').count(), 0)
          assert.ok(selectedPair === (await snapshot()))
        } else {
          const redo = page.getByRole('button', { name: '加入重填的' + names[index] })
          const fresh = page.getByRole('button', { name: '加入新填的' + names[9] })
          assert.equal(await el('.sp-recent').count(), 2)
          assert.equal(await redo.getAttribute('aria-pressed'), 'false')
          assert.equal(await fresh.getAttribute('aria-pressed'), 'false')
          assert.match(await el('.sp-selection summary').innerText(), /1\/10/)
          assert.ok(selectedPair !== (await snapshot()))
          await redo.tap()
          await rendered()
          assert.ok(selectedPair === (await snapshot()))
          assert.equal(await fresh.getAttribute('aria-pressed'), 'false')
          await close()
          await tap('.pl-dock .pl-main')
          await rendered()
          assert.equal(await el('.sp-recent').count(), 1)
          assert.equal(await fresh.getAttribute('aria-pressed'), 'false')
          assert.ok(selectedPair === (await snapshot()))
        }
        await close()
      }
    }
    if (width === 390) {
      for (let i = 0; i < 61; i++) {
        await pending(i + 1, i)
        if (i) await page.waitForTimeout(230) // Beyond the cross-card tap guard.
        await el('.slide-scale button')
          .nth(i % 5)
          .tap()
      }
      await el('dialog .pl-canvas').waitFor()
      assert.deepEqual(await dimensions(), [1200, 1500])
      // A dense card is just a preview. Tapping tiny logos should zoom,
      // never edit the file. The full-size list still has individual toggles.
      assert.equal(await el('.sp-mark').count(), 0)
      assert.equal(await el('.sp-volume').count(), 62)
      const zoomCorner = async () => {
        const originalRect = (await image.boundingBox())!
        await image.tap({ position: { x: originalRect.width * 0.9, y: originalRect.height * 0.9 } })
        await el('.sp-enlarged').waitFor()
        assert.ok(
          await el('.sp-pan').evaluate((area) => {
            const canvas = area.querySelector('canvas')!.getBoundingClientRect()
            const box = area.getBoundingClientRect()
            return (
              canvas.left + canvas.width * 0.9 <= box.right && canvas.top + canvas.height * 0.9 <= box.bottom
            )
          }),
        )
        await page.keyboard.press('Escape')
        await el('.sp-enlarged').waitFor({ state: 'detached' })
      }
      const beforeZoom = await snapshot()
      await zoomCorner()
      await tap('.sp-zoom')
      assert.ok(
        await el('.sp-pan[data-zoom=true]').evaluate((box) => {
          const image = box.querySelector('canvas')!.getBoundingClientRect()
          const view = box.getBoundingClientRect()
          // The central 760 design pixels contain all the logos.
          return (
            image.left + (image.width * 220) / 1200 >= view.left - 1 &&
            image.left + (image.width * 980) / 1200 <= view.right + 1
          )
        }),
      )
      await page.keyboard.press('Escape')
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      assert.equal(await snapshot(), beforeZoom)
      await settings()
      await tap('.sp-logos summary')
      const controls = el('.sp-choice .pl-link')
      const wide = el('.sp-choice .pl-link[aria-pressed=true]')
      assert.equal(await wide.count(), 61)
      await controls.last().tap()
      await rendered()
      assert.equal(await wide.count(), 60)
      await controls.first().tap()
      await rendered()
      assert.equal(await wide.count(), 59)
      assert.notEqual(await snapshot(), beforeZoom)
      await tap('.sp-logos summary')
      await compact.tap()
      await rendered()
      assert.equal(await wide.count(), 0)
      const legend = await image.getAttribute('aria-label')
      for (const name of ['明顯偏藍', '稍偏藍', '多元', '稍偏綠', '明顯偏綠']) {
        assert.ok(legend?.includes(name + '，網站 '))
      }
      assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /已填 61 家/)
      await full.tap()
      await rendered()
      await page.setViewportSize({ width: 320, height: 580 })
      await el('.sp-formats button').nth(1).tap()
      await rendered()
      assert.equal(await el('.sp-preview a').count(), 0)
      await el('dialog').evaluate((dialog) => dialog.scrollTo(0, 0))
      assert.equal(await el('.sp-mark').count(), 0)
      await zoomCorner()
      await el('.sp-formats button').nth(2).tap()
      await rendered()
      await tap('.sp-zoom')
      assert.ok(
        await el('.sp-pan[data-zoom=true]').evaluate(
          (box) => box.querySelector('canvas')!.clientWidth >= box.clientWidth - 1 && box.scrollTop === 0,
        ),
      )
      await tap('.sp-scale')
      await el('.sp-pan[data-zoom=false]').waitFor()
      await page.keyboard.press('Escape')
      await el('.sp-enlarged').waitFor({ state: 'detached' })
      await tap('.sp-selection summary')
      await page.getByText('全部取消').tap()
      for (const name of ['Yahoo', '聯合報', '沃草']) {
        await page.getByRole('searchbox', { name: '搜尋已答媒體' }).fill(name)
        await tap('.sp-selection .pl-pick')
      }
      await page.getByText('只看已選').tap()
      const search = page.getByRole('searchbox', { name: '搜尋已答媒體' })
      assert.equal(await search.inputValue(), '沃草')
      await search.fill('')
      assert.equal(await el('.sp-selection .pl-pick').count(), 3)
      assert.ok(await page.getByRole('switch', { name: '自動全選' }).isDisabled())
      await search.fill('中央社')
      assert.equal(await el('.sp-selection .pl-pick').count(), 0)
      assert.ok(await page.getByText('只選符合的 0 家').isDisabled())
      await page.getByText('只看已選').tap()
      assert.equal(await search.inputValue(), '中央社')
      assert.equal(await el('.sp-selection .pl-pick').count(), 1)
      await search.fill('鏡')
      assert.equal(await el('.sp-selection .pl-pick').count(), 3)
      await page.getByText('只選符合的 3 家').tap()
      assert.equal(await search.inputValue(), '鏡')
      assert.equal(await el('.sp-selection .pl-pick[aria-pressed=true]').count(), 3)
      await search.fill('')
      assert.equal(await el('.sp-selection .pl-pick[aria-pressed=true]').count(), 3)
      const syncAll = page.getByRole('switch', { name: '自動全選' })
      await syncAll.tap()
      assert.equal(await syncAll.getAttribute('aria-checked'), 'true')
      // Re-selecting the last item by hand keeps an explicitly fixed list fixed.
      await syncAll.tap()
      await tap('.sp-selection .pl-pick')
      await tap('.sp-selection .pl-pick')
      await rendered()
      await sign.tap()
      await page.waitForTimeout(150) // Allow the pending details toggle to run.
      const input = (await signature.boundingBox())!
      const header = (await el('.pl-head').first().boundingBox())!
      assert.ok(input.y >= header.y + header.height && input.y + input.height <= 580)
      assert.ok(await signature.evaluate((field) => field === document.activeElement))
      await close()
      // The trailing click from the last touch must not activate the newly
      // opened preview's return link at the same tablet coordinates.
      await page.setViewportSize({ width: 768, height: 1024 })
      await tap('.pl-clear')
      await el('.slide-scale button').nth(2).tap()
      await rendered()
      // Even after explicitly choosing all, clearing and re-answering
      // does not grant permission to include that answer a second time.
      assert.equal(await wide.count(), 60)
      assert.match(await el('.sp-selection summary').innerText(), /60\/61/)
      assert.ok(!(await image.getAttribute('aria-label'))?.includes(names[60]))
      await tap('.sp-selection summary')
      await el('.sp-selection .pl-pick[aria-pressed=false]').tap()
      await rendered()
      assert.equal(await wide.count(), 61)
      assert.match(await el('.sp-selection summary').innerText(), /已固定 61\/61/)
      await tap('.sp-done')
      await close()
      await page.setViewportSize({ width: 390, height: 844 })
      await tap('.pl-dock .pl-link')
      await pending(61, 60)
      await page.reload()
      for (let i = 0; i < 61; i++) {
        if (i) await page.waitForTimeout(440) // Deliberate repeated skips are distinct from a double tap.
        await tap('.slide-actions button:last-child')
      }
      await el('dialog .pl-pick').first().waitFor()
      assert.equal(await el('.pl-canvas').count(), 0)
      await tap('dialog .pl-pick')
      await el('.slide-scale button').nth(2).tap()
      assert.equal(await el('.slide-card strong').innerText(), names[1])
      await tap('.pl-dock .pl-main')
      await rendered()
      assert.equal(await markCount.count(), 1)
      await page.getByText('補答略過的 60 家').tap()
      assert.equal(await el('dialog .pl-pick').count(), 60)
      await tap('dialog .pl-pick')
      await el('.slide-scale button').nth(4).tap()
      assert.equal(await el('.slide-card strong').innerText(), names[2])
      assert.equal(await el('dialog').count(), 0)
    }
    await check()
    console.log(width, '觸控與分享通過')
    await page.close()
  }
} finally {
  await browser.close()
}
