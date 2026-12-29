// Run against a real, locally built play snapshot. Block every external request.
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
try {
  for (const [width, height] of [
    [320, 580],
    [390, 844],
    [1024, 710],
    [1440, 900],
  ]) {
    const mobile = width < 960
    const page = await browser.newPage({
      viewport: { width, height },
      locale: 'zh-TW',
      hasTouch: mobile,
      isMobile: mobile,
      colorScheme: width === 390 ? 'dark' : 'light',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(5500)
    // Read back exactly what the copy button writes without touching the OS clipboard.
    await page.addInitScript(() => {
      let value = ''
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            value = text
          },
          readText: async () => {
            const root = document.body.dataset
            if (root.denyPaste) throw new DOMException('test', 'NotAllowedError')
            root.clipReads = String(Number(root.clipReads || 0) + 1)
            return value
          },
        },
      })
    })
    // Exercise text-only Web Share locally. Never open a system sheet in tests.
    if (mobile)
      await page.addInitScript(() => {
        Object.defineProperties(navigator, {
          canShare: { configurable: true, value: (data: ShareData) => !!data.text && !data.files },
          share: {
            configurable: true,
            value: async (data: ShareData) => {
              const root = document.body.dataset
              if (root.shareFailure) throw new DOMException('test', root.shareFailure)
              root.sharedCard = JSON.stringify(data)
            },
          },
        })
      })
    const errors: string[] = []
    const requests: URL[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route(/^https?:/, (route) => {
      requests.push(new URL(route.request().url()))
      return route.abort()
    })
    await page.goto(pathToFileURL(process.argv[2] ?? 'private/play/index.html').href)
    const el = (s: string) => page.locator(s)
    const press = (s: string) => (mobile ? el(s).first().tap() : el(s).first().click())
    const startClear = async () => {
      await page.getByRole('button', { name: /清除朋友卡\s*並關閉/ }).waitFor()
      await press('.pl-head .friend-close')
      await el('.friend-close[data-confirm=true]:focus').waitFor()
      await page.getByRole('button', { name: /^確認清除/ }).waitFor()
    }
    const clearCard = async () => {
      await startClear()
      await press('.friend-close[data-confirm=true]')
    }
    const verifyEscape = async (opener: string, card: string) => {
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
      assert.equal(await el(opener).innerText(), '繼續比對')
      await press(opener)
      await el('.friend-score[data-invalid=false]').waitFor()
      assert.equal(await el('.sp-friends textarea:not([readonly])').inputValue(), card)
      const fold = el('.friend-close + .friend-fold:last-child')
      assert.equal(await fold.innerText(), '收起')
      const left = (await el('.friend-close').boundingBox())!
      const right = (await fold.boundingBox())!
      assert.ok(left.x + left.width <= right.x)
      await startClear()
      await page.keyboard.press('Escape')
      await el('.friend-close[data-confirm=false]:focus').waitFor()
      assert.equal(await el('.sp-friends textarea:not([readonly])').inputValue(), card)
      await startClear()
      await page.keyboard.press('Tab')
      await el('.friend-fold:focus').waitFor()
      await clearCard()
      await el('dialog').waitFor({ state: 'detached' })
      assert.equal(await el(opener).innerText(), '和朋友比')
    }
    const verifyReply = async (expected: string, kind: string) => {
      assert.ok((await el('.friend-copy').innerText()).includes(kind))
      await press('.sp-manual')
      assert.ok(await el('#sp-copy').isVisible())
      assert.equal(await el('#sp-copy').inputValue(), expected)
      await page.evaluate(() => navigator.clipboard.writeText(''))
      await press('.friend-copy')
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected)
      assert.ok(await el('#sp-copy').isHidden())
      assert.match(await el('.friend-copy').innerText(), /同一版試玩檔/)
      if (mobile) {
        const send = el('.friend-share')
        assert.equal(await send.getAttribute('aria-label'), '分享我的' + kind)
        assert.ok(
          await el('.friend-send').evaluate(
            (row) =>
              row.scrollWidth <= row.clientWidth &&
              [...row.querySelectorAll('button')].every((b) => b.offsetWidth >= 44 && b.offsetHeight >= 44),
          ),
        )
        await page.evaluate(() => {
          delete document.body.dataset.sharedCard
          document.body.dataset.shareFailure = 'AbortError'
        })
        await send.tap()
        assert.equal(await el('body').getAttribute('data-shared-card'), null)
        assert.ok(await el('#sp-copy').isHidden())
        await page.evaluate(() => {
          delete document.body.dataset.shareFailure
        })
        await send.tap()
        assert.equal(await el('body').getAttribute('data-shared-card'), JSON.stringify({ text: expected }))
        await page.evaluate(() => {
          document.body.dataset.shareFailure = 'NotAllowedError'
        })
        await send.tap()
        await el('#sp-copy').waitFor()
        assert.equal(await el('#sp-copy').inputValue(), expected)
        await page.evaluate(() => {
          delete document.body.dataset.shareFailure
        })
        await press('.sp-manual')
      } else assert.equal(await el('.friend-share').count(), 0)
    }
    const visibleName = () => el('.slide-card strong').innerText()
    const initial = await visibleName()
    for (const digit of ['3', '1', '2', '4', '5', '3']) {
      await page.keyboard.press(digit)
      await el('.slide-scale button[data-active=true]:focus').waitFor()
      assert.equal(
        await el('.slide-scale button')
          .nth(Number(digit) - 1)
          .getAttribute('data-active'),
        'true',
      )
      assert.equal(await visibleName(), initial)
    }
    await page.keyboard.press('Enter')
    assert.equal(await el('.pl-last b').innerText(), '多方並陳')
    await page.reload()
    await el('.slide-scale').waitFor()
    for (const tier of [false, true]) {
      if (tier) await press('.pl-tier')
      const opener = el(tier ? '.tl-pick' : '.pl-progress')
      if (mobile) await opener.tap()
      else await opener.press('Enter')
      const input = page.getByRole('searchbox', { name: '搜尋媒體' })
      await input.waitFor()
      if (!mobile) await el((tier ? 'dialog' : '.pl-directory') + ' input[type=search]:focus').waitFor()
      assert.equal(await input.evaluate((e) => document.activeElement === e), !mobile)
      await input.press('Enter')
      await input.press('ArrowDown')
      const directory = tier || mobile ? 'dialog' : '.pl-directory'
      const focused = el(directory + ' .pl-pick:focus')
      await focused.waitFor()
      await page.keyboard.press('ArrowUp')
      assert.ok(await input.evaluate((e) => document.activeElement === e))
      for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown')
      assert.ok(
        await el(directory + ' .pl-pick')
          .nth(9)
          .evaluate((e) => {
            const box = e.getBoundingClientRect()
            return (
              e === document.activeElement &&
              box.top >=
                (document.querySelector('dialog .pl-head')?.getBoundingClientRect().bottom ??
                  e.closest('.pl-directory')!.getBoundingClientRect().top) &&
              box.bottom <= (e.closest('.pl-directory')?.getBoundingClientRect().bottom ?? innerHeight)
            )
          }),
      )
      const picked = await focused.locator('b').innerText()
      await page.keyboard.press('Enter')
      await el('dialog').waitFor({ state: 'detached' })
      if (tier) assert.ok((await el('.tl-current').getAttribute('aria-label'))?.includes(picked))
      else assert.equal(await visibleName(), picked)
      await opener.press('Enter')
      await input.fill(initial)
      assert.equal(await el(directory + ' .pl-pick').count(), 1)
      for (const key of ['Enter', 'ArrowDown']) {
        await input.dispatchEvent('keydown', { key, isComposing: true, bubbles: true })
        assert.ok(await input.evaluate((e) => document.activeElement === e))
      }
      await input.press('Enter')
      await el('dialog').waitFor({ state: 'detached' })
      if (tier) {
        assert.equal(await el('.tl-members button').count(), 0)
        await page.getByRole('button', { name: '回到立場作答' }).click()
      }
      assert.equal(await visibleName(), initial)
    }
    await press('.pl-compare')
    await el('#sp-pasted').waitFor()
    if (!mobile) await el('#sp-pasted:focus').waitFor()
    assert.equal(await el('.sp-friends summary').isVisible(), false)
    assert.match(await el('.friend-start').innerText(), /填一家.*立場卡/)
    assert.match(await el('.friend-hint').innerText(), /和朋友比.*複製文字卡.*圖片無法比對/)
    await el('#sp-pasted').fill('哈囉')
    assert.match(await el('.friend-score').innerText(), /^讀不到文字卡/)
    assert.equal(await el('#sp-pasted').inputValue(), '哈囉')
    await el('#sp-pasted:focus').waitFor()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText('重貼')
    assert.equal(await el('#sp-pasted').inputValue(), '重貼')
    assert.equal(await el('#sp-pasted').getAttribute('aria-invalid'), 'true')
    assert.match(await el('.friend-score').innerText(), /和朋友比.*複製文字卡/)
    await press('.friend-reset')
    assert.equal(await el('.friend-copy').count(), 0)
    // Escape can arrive after the reset button unmounts but before textarea focus.
    // The next click on a nearby report must not be mistaken for a double-tap.
    await page.keyboard.press('Escape')
    await el('dialog').waitFor({ state: 'detached' })
    const sources = (selector: string) =>
      el(selector).evaluateAll((images) => images.map((img) => (img as HTMLImageElement).src))
    const preview = await sources('.slide-news .rp-mark img')
    if (mobile) await press('.slide-news')
    else {
      assert.ok((await el('.rp-deskhead').innerText()).includes(initial))
      const card = (await el('.slide-card').boundingBox())!
      const rail = (await el('.pl-rail').boundingBox())!
      assert.ok(rail.x > card.x + card.width && rail.y < card.y + card.height)
    }
    const story = el('.rp-story').first()
    if (mobile) {
      const photos = (await sources('.rp-photo')).slice(0, 2)
      assert.ok(preview.length === photos.length && preview.every((src, i) => src === photos[i]))
    }
    if (await story.count()) {
      const links = await el('.rp-story a').evaluateAll((nodes) =>
        nodes.map((n) => [n.getAttribute('href'), n.getAttribute('rel')]),
      )
      for (const [href, rel] of links) {
        assert.match(href!, /^https?:\/\//)
        assert.match(rel!, /noreferrer/)
      }
      const photos = await el('.rp-photo').evaluateAll(async (nodes) =>
        Promise.all(
          nodes.map(async (n) => {
            const image = n as HTMLImageElement
            await image.decode()
            return image.naturalWidth > 0 && image.src.startsWith('data:image/webp;base64,')
          }),
        ),
      )
      assert.ok(photos.every(Boolean))
      const canCompare = await story.getByRole('button', { name: /同議題/ }).count()
      if (
        await el('.rp-tools')
          .getByRole('button', { name: /同議題/ })
          .count()
      )
        assert.ok(canCompare)
      const summary = story.getByRole('button', { name: /看摘要|看摘句/ })
      if (await summary.count()) {
        await summary.click()
        await story.locator('.rp-abstract').waitFor({ state: 'visible' })
        if (!mobile) {
          await page.keyboard.press('ArrowRight')
          await el('.slide-scale [data-active=true]:focus').waitFor()
          assert.match(await el('.slide-stamp').innerText(), /稍偏綠/)
          await page.keyboard.press('Escape')
          assert.ok(await story.locator('.rp-abstract').isVisible())
        }
        const abstract = (await story.locator('.rp-abstract').boundingBox())!
        const region = (await el('.pl-news').boundingBox())!
        assert.ok(abstract.y + Math.min(82, abstract.height) <= region.y + region.height)
        const tools = (await story.locator('.rp-tools').boundingBox())!
        if (abstract.height + tools.height + 12 <= region.height)
          assert.ok(abstract.y + abstract.height <= region.y + region.height + 1)
        if (canCompare) {
          await story.getByRole('button', { name: /同議題/ }).click()
          const other = story.locator('.rp-others a').first()
          assert.ok(await other.isVisible())
          if (mobile) {
            const headline = (await story.locator('.rp-copy b').boundingBox())!
            const peer = (await other.boundingBox())!
            assert.ok(headline.y >= region.y && peer.y + peer.height <= region.y + region.height)
            const last = (await story.locator('.rp-others a').last().boundingBox())!
            if (last.y + last.height - headline.y + 18 <= region.height)
              assert.ok(last.y + last.height <= region.y + region.height)
          }
        }
      }
    }
    assert.equal(requests.length, 0)
    // A lower article can push the controls a whole screen away. Both
    // ways of collapsing it should restore the original reading position.
    const later = el('.rp-story')
      .filter({ has: el('.rp-expand') })
      .nth(1)
    if (await later.count()) {
      const toggle = later.locator('.rp-expand')
      await toggle.scrollIntoViewIfNeeded()
      const position = () => el('.pl-news').evaluate((node) => node.scrollTop)
      const before = await position()
      await toggle.click()
      const end = later.locator('.rp-collapse')
      if (await end.count()) {
        await end.click()
        assert.ok(await toggle.evaluate((node) => document.activeElement === node))
      } else await toggle.click()
      assert.ok(Math.abs((await position()) - before) <= 1)
    }
    await press('.pl-search-news summary')
    assert.equal(await el('.pl-find button').count(), 0)
    await el('.pl-find input:focus').waitFor()
    assert.ok(
      await el('.pl-find input').evaluate(
        (input: HTMLInputElement) => input.selectionStart === 0 && input.selectionEnd === input.value.length,
      ),
    )
    await page.keyboard.press('ArrowLeft')
    assert.ok(await el('.pl-find input:focus').count())
    assert.equal(await el('.slide-stamp').count(), 0)
    if (await story.count()) {
      const piece = (await story.locator('.rp-copy b').innerText()).trim().slice(0, 4)
      await el('.pl-find input').fill(piece)
      assert.equal(await el('.pl-stories mark').first().innerText(), piece)
      assert.ok(await el('.pl-find input:focus').count())
      await el('.pl-find input').fill('')
      assert.equal(await el('.pl-sort strong').count(), 0)
      await el('.pl-find input').fill(piece)
      await el('.pl-find input').press('Enter')
      await el('.pl-sort strong').waitFor()
      assert.ok((await el('.pl-stories').innerText()).includes(piece))
      assert.equal(await el('.pl-stories mark').first().innerText(), piece)
      assert.equal(requests.length, 0)
      await press('.pl-source-note button')
      await press('.pl-search-news summary')
    }
    await el('.pl-find input').fill('空結果驗證-!@#')
    await el('.pl-find input').press('Enter')
    assert.equal(requests.length, 0)
    assert.equal(await story.count(), 0)
    assert.equal(await el('.pl-skip-reference').count(), 0)
    await el('.pl-find input:focus').waitFor()
    assert.ok(
      await el('.rp-online .pl-main').evaluate(
        (b) => b.getBoundingClientRect().right <= innerWidth && b.scrollWidth <= b.clientWidth,
      ),
    )
    assert.ok(
      await el('.pl-update')
        .getByText(/本機查無結果，可連線搜尋/)
        .isVisible(),
    )
    await page.getByRole('button', { name: '連線搜尋' }).click()
    await el('.pl-update')
      .getByText(/目前無法連線，請稍後再試或回原列表/)
      .waitFor()
    assert.equal(await el('.pl-find input').inputValue(), '空結果驗證-!@#')
    assert.equal(requests.shift()?.origin, 'https://tag.observe.tw')
    await el('.rp-online button:focus').waitFor()
    await page.keyboard.press('Escape')
    await el('.pl-search-news:not([open]) summary:focus').waitFor()
    assert.ok(
      await el('.pl-search-news summary').evaluate((node) => {
        const edge = node.closest('.pl-news')!.getBoundingClientRect()
        const box = node.getBoundingClientRect()
        const css = getComputedStyle(node)
        const gap = parseFloat(css.outlineOffset) + parseFloat(css.outlineWidth)
        return box.top - gap >= edge.top - 1 && box.right + gap <= edge.right + 1
      }),
    )
    assert.ok(await el('.rp-unsure').isVisible())
    await press('.pl-source-note button')
    await press('.pl-search-news summary')
    await el('.pl-find input').fill('議會')
    const before = await el('.pl-stories').innerText()
    await page.getByRole('button', { name: '連線搜尋' }).click()
    await el('.pl-update')
      .getByText(/目前無法連線/)
      .waitFor()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].origin, 'https://tag.observe.tw')
    assert.equal(requests[0].searchParams.get('q'), '議會')
    assert.equal(await el('.pl-stories').innerText(), before)
    // Replay a successful response locally. Both results must survive consecutive offline searches.
    if (width === 1024) {
      await page.route('https://tag.observe.tw/api/v1/articles?*', (route) =>
        route.fulfill({
          json: {
            articles: ['甲查詢', '乙查詢'].map((title, i) => ({
              title,
              publishedAt: new Date().toISOString(),
              media: requests[0].searchParams.get('media'),
              url: 'https://example.org/' + i,
            })),
          },
        }),
      )
      await page.getByRole('button', { name: '連線搜尋' }).click()
      await el('.pl-sort').getByText('已更新報導').waitFor()
      for (const title of ['甲查詢', '乙查詢']) {
        await press('.pl-search-news summary')
        await el('.pl-find input').fill(title)
        await el('.pl-find input').press('Enter')
        await el('.pl-sort').getByText('本機搜尋').waitFor()
        assert.equal(
          await story
            .locator('.rp-copy b')
            .innerText()
            .then((s) => s.trim()),
          title,
        )
      }
    } else await press('.pl-search-news summary')
    if (mobile) {
      assert.equal(await el('.rp-answer button').count(), 5)
      await press('.rp-answer button')
      assert.equal(await el('dialog').count(), 0)
    } else await press('.slide-scale button')
    const next = await visibleName()
    assert.notEqual(next, initial)
    if (!mobile) {
      assert.ok((await el('.rp-deskhead').innerText()).includes(next))
      assert.equal(await el('.pl-news').evaluate((e) => e.scrollTop), 0)
      const head = await el('.pl-top').boundingBox()
      const layout = () =>
        el('.slide-play h1, .slide-deck, .slide-scale, .slide-news, .pl-dock').evaluateAll((elements) =>
          elements.map((e) => {
            const { top, height, left, width } = e.getBoundingClientRect()
            return [top, height, left, width]
          }),
        )
      const opened = await layout()
      assert.equal(await el('.slide-news').getAttribute('aria-pressed'), 'true')
      await press('.pl-progress')
      assert.equal(await el('.pl-progress').getAttribute('aria-pressed'), 'true')
      assert.equal(await el('.pl-rail').count(), 0)
      const folded = await el('.pl-top').boundingBox()
      assert.ok(head && folded)
      const closed = await layout()
      assert.equal(opened.length, 5)
      assert.equal(closed.length, 5)
      for (const [i, rect] of opened.entries())
        for (const j of [0, 1, 2, 3])
          assert.ok(Math.abs(rect[j] - closed[i][j]) <= 1, '開關報導時維持作答區大小與位置')
      assert.equal(
        await el('.pl-directory .pl-pick').count(),
        await page.evaluate(() => JSON.parse(document.getElementById('play-data')!.textContent!).rows.length),
      )
      await press('.pl-progress')
      assert.match(await el('.pl-directory .pl-pick').first().innerText(), /明顯偏藍/)
      await el('.slide-news svg').waitFor()
      await el('.pl-directory input:focus').waitFor()
      await page.keyboard.press('ArrowDown')
      await el('.pl-directory .pl-pick:focus').waitFor()
      for (const key of ['x', 'y', 'width', 'height'] as const)
        assert.ok(Math.abs(head[key] - folded[key]) < 0.1, '收起報導不應移動頂列')
      await press('.slide-news')
      await el('.rp-deskhead').waitFor()
    }
    await press('.pl-compare')
    await el('dialog[aria-label=比對文字卡]').waitFor()
    // A sticky preview can cover the comparison even when its rows exist.
    const checkPair = async () => {
      assert.ok(await el('.sp-frame').isHidden())
      for (const selector of ['.friend-score', 'tbody .sp-pair']) {
        assert.ok(
          await el(selector)
            .first()
            .evaluate((element) => {
              const { x, y, width, height } = element.getBoundingClientRect()
              return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
            }),
          selector + ' should be unobstructed',
        )
      }
    }
    const copy = await el('#sp-copy').inputValue()
    assert.ok(copy.endsWith('用同一版 Lean 試玩檔，貼到「和朋友比」'))
    assert.equal(await el('.sp-back-card').innerText(), '看圖卡')
    assert.ok(await el('.sp-frame').isHidden())
    await press('.sp-manual')
    assert.match((await el('#sp-pasted').getAttribute('placeholder'))!, /圖片無法比對/)
    if (mobile) {
      await page.evaluate(() => navigator.clipboard.writeText(''))
      await press('.friend-paste')
      assert.match(await el('.friend-score').innerText(), /剪貼簿沒有文字/)
      await page.evaluate(() => navigator.clipboard.writeText('這是錯誤的剪貼簿'))
      await press('.friend-paste')
      assert.equal(await el('.friend-paste').innerText(), '重新貼上')
      assert.equal(await el('#sp-pasted').inputValue(), '')
      await page.evaluate((text) => {
        delete document.body.dataset.clipReads
        return navigator.clipboard.writeText('15:00 小明：' + text + '\n不留下這句')
      }, copy)
      await el('.friend-paste').waitFor()
      assert.equal(await page.locator('body').getAttribute('data-clip-reads'), null)
      await press('.friend-paste')
      assert.equal(await page.locator('body').getAttribute('data-clip-reads'), '1')
      assert.doesNotMatch(await el('#sp-pasted').inputValue(), /小明|不留下這句/)
    } else {
      assert.equal(await page.locator('body').getAttribute('data-clip-reads'), null)
      await page.evaluate((text) => navigator.clipboard.writeText(text), copy)
      await press('.friend-paste')
      assert.equal(await page.locator('body').getAttribute('data-clip-reads'), '1')
    }
    assert.match(await el('.friend-score').innerText(), /和你的文字卡一樣/)
    assert.match(await el('.friend-breakdown').innerText(), /相同\s*1 家\s*差一格\s*0 家\s*差兩格以上\s*0 家/)
    assert.equal(await el('.friend-result tbody tr').count(), 1)
    await press('.friend-reset')
    if (mobile) {
      if (width === 390) {
        await page.evaluate(() => navigator.clipboard.writeText('不是一張卡'))
        await press('.friend-paste')
        assert.match(await el('.friend-score').innerText(), /讀不到文字卡/)
      }
      await page.evaluate(() => (document.body.dataset.denyPaste = '1'))
      await press('.friend-paste')
      await el('#sp-pasted:focus').waitFor()
      assert.equal(await el('.friend-score').count(), 0)
      assert.match(await el('#sp-pasted-hint').innerText(), /無法讀取剪貼簿，請長按/)
      assert.equal(await el('#sp-pasted').getAttribute('aria-invalid'), 'false')
      assert.match((await el('#sp-pasted').getAttribute('placeholder'))!, /長按/)
      await page.evaluate(() => {
        delete document.body.dataset.denyPaste
      })
    }
    await press('.sp-manual')
    await el('#sp-pasted').fill('這是我的看法\n' + copy + '\n你覺得呢？')
    assert.ok(await el('#sp-copy').isHidden())
    const feedback = (await el('.sp-friends p[role=status]').boundingBox())!
    assert.ok(feedback.y >= 0 && feedback.y + feedback.height <= height)
    assert.equal(await el('.sp-pair').count(), 2)
    assert.ok(await el('#sp-pasted').isHidden())
    await checkPair()
    await el('.friend-result:focus').waitFor()
    await page.keyboard.press('Tab')
    await el('.friend-edit:focus').waitFor()
    await page.keyboard.press('Shift+Tab')
    await el('.friend-reset:focus').waitFor()
    await el('dialog').evaluate((sheet) => {
      sheet.scrollTop = sheet.scrollHeight
    })
    await el('.friend-send .sp-manual').focus()
    await page.keyboard.press('Tab')
    await el('.friend-reset:focus').waitFor()
    assert.ok(
      await el('.friend-reset').evaluate((button) => {
        const r = button.getBoundingClientRect()
        return [3, r.height / 2, r.height - 3].every((offset) =>
          button.contains(document.elementFromPoint(r.left + r.width / 2, r.y + offset)),
        )
      }),
    )
    await el('.friend-result').focus()
    await page.keyboard.press('PageDown')
    await page.keyboard.press('Space')
    assert.equal(await el('tbody tr').count(), 1)
    await press('.friend-reset')
    await el('#sp-pasted:focus').waitFor()
    assert.equal(await el('#sp-pasted').inputValue(), '')
    const undated = copy.split('\n')
    undated.splice(1, 1)
    await el('#sp-pasted').fill(undated.join('\n') + '\n你覺得呢？')
    await el('.friend-period').waitFor()
    assert.match(await el('.friend-period').innerText(), /觀察期間不明[\s\S]*朋友\s*未附日期/)
    await press('.friend-fold')
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-compare')
    await el('.friend-period').waitFor()
    assert.match(await el('.friend-period').innerText(), /朋友\s*未附日期/)
    assert.equal(await el('#sp-copy').inputValue(), copy)
    await press('.friend-reset')
    const yesterday = copy.split('\n')
    const backOneDay = (s: string) =>
      new Date(Date.parse(s.replaceAll('/', '-') + 'T00:00:00Z') - 86400000)
        .toISOString()
        .slice(0, 10)
        .replaceAll('-', '/')
    yesterday[1] = yesterday[1].split(' – ').map(backOneDay).join(' – ')
    yesterday[0] = yesterday[0].replace('1 家', '2 家')
    yesterday.splice(3, 0, next + '　稍偏綠')
    await el('#sp-pasted').fill('14:32 小明：' + yesterday.join('\n'))
    assert.equal(await el('.sp-pair').count(), 2)
    assert.match(await el('.friend-period').innerText(), /期間不同/)
    await press('.sp-back-card')
    await press('.pl-resume')
    await el('dialog').waitFor({ state: 'detached' })
    assert.equal(await el('.pl-compare').innerText(), '繼續比對')
    // At 1440px, resume and compare are only 21px apart. A keyboard
    // answer between them must end the old sheet's tap guard.
    await el('.slide-scale button').last().press('Enter')
    await press('.pl-compare')
    await el('.friend-period').waitFor()
    assert.equal(await el('.friend-result tbody tr').count(), 2)
    assert.ok((await el('.friend-period').innerText()).includes(yesterday[1]))
    assert.doesNotMatch(await el('#sp-pasted').inputValue(), /14:32|小明/)
    const tapBackdrop = () => (mobile ? page.touchscreen.tap(100, 6) : page.mouse.click(10, 10))
    await tapBackdrop()
    await el('dialog').waitFor({ state: 'detached' })
    assert.equal(await el('.pl-compare').innerText(), '繼續比對')
    await press('.pl-compare')
    await el('.friend-period').waitFor()
    await press('.friend-fold')
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-compare')
    await el('.friend-period').waitFor()
    assert.equal(await el('.friend-result tbody tr').count(), 2)
    await clearCard()
    await el('dialog').waitFor({ state: 'detached' })
    await el('.pl-feedback .pl-link').press('Enter')
    await press('.pl-compare')
    assert.equal(await el('#sp-pasted').inputValue(), '')
    await el('#sp-pasted').fill('錯貼的聊天訊息')
    assert.match(await el('.friend-score').innerText(), /讀不到文字卡/)
    await press('.friend-copy')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), copy)
    await el('#sp-pasted').fill('Lean · 從夯到拉 · 1 家')
    assert.equal(await el('.friend-copy, #sp-copy').count(), 0)
    await press('.friend-reset')
    assert.equal(await el('#sp-pasted').inputValue(), '')
    assert.equal(await el('.friend-copy').count(), 1)
    await el('#sp-pasted').fill('錯貼的聊天訊息')
    await press('.sp-back-card')
    await el('dialog[aria-label=預覽圖卡]').waitFor()
    assert.equal(await el('#sp-pasted').inputValue(), '')
    await press('.pl-head button')
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-dock .pl-main')
    if (!mobile) {
      assert.ok(!(await el('.sp-settings[open]').count()))
      await press('.sp-settings > summary')
      assert.ok(await el('.sp-settings[open]').isVisible())
      for (const selector of [
        '.sp-formats button:nth-child(2)',
        '.sp-mode button:last-child',
        '.sp-formats button:first-child',
        '.sp-mode button:first-child',
      ]) {
        await press(selector)
        await el('.sp-preview[aria-busy=false]').waitFor()
        assert.ok(
          await el('.pl-canvas').evaluate((canvas) => {
            const frame = canvas.getBoundingClientRect()
            const modal = canvas.closest('dialog')!
            const tools = modal.querySelector('.sp-mode')!.getBoundingClientRect()
            return (
              frame.top >= modal.querySelector('.pl-head')!.getBoundingClientRect().bottom &&
              frame.right <= tools.left &&
              Math.max(frame.bottom, tools.bottom) <= modal.getBoundingClientRect().bottom
            )
          }),
        )
      }
      // Opening either disclosure must leave the preview and its top controls in place.
      const frame = el('.sp-frame canvas')
      const top = (await frame.boundingBox())!.y
      await press('.sp-logos > summary')
      await page.getByRole('button', { name: '署名', exact: true }).click()
      await el('.sp-author input').waitFor()
      await press('.sp-data > summary')
      await el('.sp-settings').evaluate((settings) => settings.scrollTo(0, settings.scrollHeight))
      await el('.sp-data[open]').waitFor()
      assert.ok(
        await el('.sp-controls').evaluate((controls) => {
          const modal = controls.closest('dialog')!
          return (
            modal.scrollTop === 0 &&
            controls.getBoundingClientRect().top >=
              modal.querySelector('.pl-head')!.getBoundingClientRect().bottom
          )
        }),
      )
      assert.ok(Math.abs((await frame.boundingBox())!.y - top) < 1)
      await page.getByRole('button', { name: '匿名', exact: true }).click()
    }
    const invite = page.getByRole('button', { name: /複製邀請連結/ })
    await invite.click()
    assert.match(await el('.sp-status').innerText(), /已複製作答連結/)
    await press('.sp-friends summary')
    assert.equal(await el('.sp-back-card').innerText(), '回圖卡')
    await press('.friend-copy')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), copy)
    await press('.sp-back-card')
    await invite.waitFor()
    assert.equal(await el('.sp-status').innerText(), '')
    await invite.click()
    await press('.sp-friends summary')
    await el('dialog[aria-label=比對文字卡]').waitFor()
    assert.doesNotMatch(await el('.sp-friends').innerText(), /已複製/)
    assert.ok(await el('.sp-frame').isHidden())
    await el('#sp-pasted').fill(copy)
    await checkPair()
    await press('.friend-reset')
    await press('.sp-back-card')
    await el('.sp-preview[aria-busy=false]').waitFor()
    await press('.sp-back-compare')
    await el('.friend-result table').waitFor()
    assert.equal(await el('#sp-pasted').inputValue(), copy)
    await clearCard()
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-dock .pl-main')
    await el('.sp-preview[aria-busy=false]').waitFor()
    await press('.sp-selection summary')
    const toggleSelection = el('.sp-pick-actions button').last()
    const beforeClear = await toggleSelection.boundingBox()
    await page.getByText('全部取消', { exact: true }).click()
    if (!mobile) assert.deepEqual(await toggleSelection.boundingBox(), beforeClear)
    await press('.pl-head button')
    await press('.pl-compare')
    await el('#sp-pasted').waitFor()
    assert.equal(await el('.sp-selection[open], #sp-copy').count(), 0)
    await el('#sp-pasted').fill(copy)
    assert.equal(await el('.sp-pair').count(), 2)
    assert.equal(await el('.friend-copy, #sp-copy').count(), 0)
    await press('.sp-friends button')
    await el('.sp-selection[open]').waitFor()
    await page.getByText('還原選取', { exact: true }).click()
    assert.equal(await el('#sp-pasted').inputValue(), copy)
    assert.equal(await el('.pl-caption').innerText(), '續填保留朋友卡')
    await press('.pl-head .pl-resume')
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-compare')
    await el('.friend-reset').waitFor()
    for (const method of ['Escape', 'cancel']) {
      await startClear()
      await press('.friend-reset')
      await el('#sp-pasted').waitFor({ state: 'visible' })
      assert.ok(await el('.pl-head .friend-close').isHidden())
      assert.ok(await el('.pl-head .friend-fold').isHidden())
      if (method === 'cancel') {
        await el('#sp-pasted').fill('無效的聊天轉貼')
        await press('.friend-cancel')
      } else await page.keyboard.press('Escape')
      await el('.friend-result table').waitFor()
      assert.equal(await el('#sp-pasted').inputValue(), copy)
    }
    await clearCard()
    await el('dialog').waitFor({ state: 'detached' })
    assert.equal(await el('.pl-compare').innerText(), '和朋友比')
    // The tier shortcut can sit immediately under the close button.
    await page.waitForTimeout(370)
    await press('.pl-tier')
    assert.equal(await el('.tl-target').count(), 5)
    const empty = (await el('.tl-row').first().boundingBox())!
    const x = empty.x + empty.width - 18
    const y = empty.y + empty.height / 2
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    assert.equal(await el('[data-level="0"] .tl-members button').count(), 1)
    assert.match((await el('.tl-target').first().getAttribute('aria-label')) ?? '', /排到夯，目前 1 家/)
    assert.match(await el('.tl-instruction').innerText(), /整體評價/)
    await press('.tl-undo')
    // A fast keyboard user can focus a level before the next animation frame.
    await el('.tl-pick').press('Enter')
    await el('.tl-sheet').waitFor()
    const moved = await page.evaluate(async () => {
      const modal = document.querySelector('dialog')!
      const next = document.querySelector<HTMLButtonElement>('.tl-target')!
      await new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (modal.isConnected) return
          observer.disconnect()
          next.focus()
          requestAnimationFrame(() => resolve())
        })
        observer.observe(modal.parentElement!, { childList: true })
        modal.querySelector<HTMLButtonElement>('.pl-head button')!.click()
      })
      return next === document.activeElement
    })
    assert.ok(moved)
    await el('.tl-news').press('Enter')
    await el('.tl-sheet').waitFor()
    await page.keyboard.press('Escape')
    await el('.tl-news:focus').waitFor()
    await press('.tl-news')
    assert.deepEqual(await el('.rp-levels button').allInnerTexts(), ['夯', '頂級', '人上人', 'NPC', '拉完了'])
    const bottom = (await el('.rp-levels button:last-child').boundingBox())!
    await press('.rp-levels button:last-child')
    if (mobile) await page.touchscreen.tap(bottom.x + bottom.width / 2, bottom.y + bottom.height / 2)
    assert.equal(await el('dialog').count(), 0)
    await press('.tl-tools button:last-child')
    const pending = await el('.tl-current').getAttribute('aria-label')
    const ordering = await page.evaluate(() =>
      JSON.parse(document.getElementById('play-data')!.textContent!)
        .rows.slice(1, 3)
        .map((m: { name: string }) => m.name),
    )
    await press('.tp-button')
    const orderedCard = [
      'Lean · 從夯到拉 · 2 家',
      ...ordering.map((name: string) => name + '　頂級'),
      '用同一版 Lean 試玩檔，貼到「和朋友比」',
    ].join('\n')
    await el('#tp-pasted').fill('14:32 小明：' + orderedCard + '\n私人附言')
    assert.ok((await el('.friend-first strong').innerText()).includes(ordering[1]))
    assert.doesNotMatch(await el('.friend-first strong').innerText(), /曾略過/)
    await press('.friend-first .rp-back')
    assert.match(await el('.friend-first strong').innerText(), /曾略過/)
    await verifyEscape('.tp-button', orderedCard)
    await page.keyboard.press('Escape')
    await el('.pl-tier:focus').waitFor()
    assert.equal(await visibleName(), next)
    assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /已填 1 家/)
    await press('.pl-tier')
    assert.equal(await el('.tl-current').getAttribute('aria-label'), pending)
    assert.equal(await el('[data-level="4"] .tl-members button').count(), 1)
    await el('.tl-return .pl-icon').press('Enter')
    await el('dialog[aria-label="從夯到拉與匿名說明"]').waitFor()
    assert.match(await el('.tl-sheet p').first().innerText(), /由上到下，從夯到拉完了/)
    assert.match(await el('.tl-sheet').innerText(), /立場已填 1 家.*從夯到拉已評 1 家/)
    await page.getByText('資料來源與期間', { exact: true }).click()
    assert.ok(await page.getByText(/報導取自新文易數/).isVisible())
    await page.getByRole('button', { name: '清除評價草稿' }).click()
    assert.ok(await page.getByRole('button', { name: /確定清除/ }).isVisible())
    assert.ok(await page.getByText('清除後無法復原').isVisible())
    await page.keyboard.press('Escape')
    await el('.tl-return .pl-icon:focus').waitFor()
    await el('.tl-return .pl-icon').press('Enter')
    await page.getByRole('button', { name: '清除評價草稿' }).waitFor()
    await page.keyboard.press('Escape')
    await el('.tl-return .pl-icon:focus').waitFor()
    assert.equal(await el('.tl-current').getAttribute('aria-label'), pending)
    assert.ok((await el('.tl-members button').boundingBox())!.width >= 44)
    await press('.tl-undo')
    assert.notEqual(await el('.tl-current').getAttribute('aria-label'), pending)
    await press('.tl-count')
    assert.equal(await el('.tl-sheet .pl-pick').count(), 1)
    const originalLevel = await el('.tl-row:has(.tl-members button)').getAttribute('data-level')
    await el('.tl-sheet .pl-pick').press('Enter')
    await el(`[data-level="${originalLevel}"] .tl-target:focus`).waitFor()
    await page.getByRole('button', { name: '保留原評' }).click()
    assert.equal(await el('.tl-members button').count(), 1)
    await press('.tl-members button')
    await page.keyboard.press('Escape')
    await el('.tl-pick').waitFor()
    await press('.tl-members button')
    const clear = (await el('.tl-clear').boundingBox())!
    const held = await el('.tl-current').getAttribute('aria-label')
    await press('.tl-clear')
    if (mobile) await page.touchscreen.tap(clear.x + clear.width / 2, clear.y + clear.height / 2)
    assert.equal(await el('.tl-current').getAttribute('aria-label'), held)
    assert.equal(await el('.tl-members button').count(), 0)
    await press('.tl-undo')
    assert.equal(await el('.tl-members button').count(), 1)
    await press('.tl-keep')
    const row = (await el('[data-level="4"]').boundingBox())!
    for (let n = 2; n <= 4; n++) {
      await page.waitForTimeout(210)
      const x = row.x + row.width / 2
      const y = row.y + row.height / 2
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      assert.equal(await el('[data-level="4"] .tl-members button').count(), n)
    }
    const strip = el('[data-level="4"] .tl-members')
    assert.ok(
      await strip.evaluate((box) => {
        const slots = box.clientWidth / box.firstElementChild!.getBoundingClientRect().width
        return slots >= 1 && Math.abs(slots - Math.round(slots)) < 0.02
      }),
    )
    await el('.tl-target').first().focus()
    for (let i = 1; i < 5; i++) {
      await page.keyboard.press('ArrowDown')
      assert.equal(await el('.tl-target:focus b').innerText(), ['夯', '頂級', '人上人', 'NPC', '拉完了'][i])
    }
    await page.keyboard.press('ArrowUp')
    assert.equal(await el('.tl-target:focus b').innerText(), 'NPC')
    await press('.tl-count')
    assert.equal(await el('.tl-sheet .pl-pick').count(), 4)
    await page.keyboard.press('Escape')
    await press('.tl-share')
    const previewCard = el('.tl-preview canvas')
    await previewCard.waitFor()
    await press('.tl-zoom')
    assert.ok(
      await el('.sp-pan[data-zoom=false]').evaluate(
        (box) => box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1,
      ),
    )
    await press('.sp-scale')
    assert.ok(await el('.sp-pan[data-zoom=true]').evaluate((box) => !box.scrollLeft && !box.scrollTop))
    const pixels = (s: string) => el(s).evaluate((e) => (e as HTMLCanvasElement).toDataURL())
    assert.ok((await pixels('.sp-pan canvas')) === (await pixels('.tl-preview canvas')))
    const legend = el('.tl-legend')
    const startX = (await legend.boundingBox())!.x
    await el('.sp-pan').evaluate((area) => area.scrollTo(area.scrollWidth, area.scrollHeight))
    assert.ok(Math.abs((await legend.boundingBox())!.x - startX) < 1)
    await press('.sp-scale')
    assert.equal(await legend.count(), 0)
    await page.keyboard.press('Escape')
    await el('.sp-enlarged').waitFor({ state: 'detached' })
    assert.ok(await previewCard.isVisible())
    await press('.tl-preview canvas')
    const whole = (await el('.sp-pan[data-zoom=false] canvas').boundingBox())!
    await el('.sp-pan canvas').click({ position: { x: whole.width * 0.6, y: whole.height * 0.55 } })
    const centered = await el('.sp-pan[data-zoom=true]').evaluate((box) => {
      const picture = box.querySelector('canvas')!.getBoundingClientRect()
      const left = box.querySelector('.tl-legend')!.getBoundingClientRect().right
      return Math.abs(picture.left + picture.width * 0.6 - (left + box.getBoundingClientRect().right) / 2)
    })
    assert.ok(centered < 4)
    await page.keyboard.press('Escape')
    await el('.sp-enlarged').waitFor({ state: 'detached' })
    await press('.tl-compare summary')
    assert.ok(await previewCard.isHidden())
    const otherCard = el('.tp-friends textarea:not([readonly])')
    const tierCopy = await el('#sp-copy').inputValue()
    assert.match(tierCopy, /從夯到拉 · 4 家/)
    assert.ok(tierCopy.endsWith('用同一版 Lean 試玩檔，貼到「和朋友比」'))
    await otherCard.fill(tierCopy.split('\n')[0])
    await el('.friend-reset').waitFor()
    assert.equal(await el('.friend-copy, #sp-copy').count(), 0)
    await otherCard.fill(copy.replaceAll('　', ' ').replace(/^/gm, '> '))
    assert.equal(await otherCard.inputValue(), copy)
    assert.match(await el('.friend-result').innerText(), /立場卡/)
    await verifyReply(copy, '立場卡')
    const compareText = await el('.friend-result table').innerText()
    await press('.friend-switch')
    assert.doesNotMatch(await el('.friend-copy').innerText(), /已複製/)
    await verifyReply(tierCopy, '評價卡')
    assert.equal(await otherCard.inputValue(), copy)
    assert.equal(await el('.friend-result table').innerText(), compareText)
    await press('.friend-switch')
    assert.equal(await el('#sp-copy').inputValue(), copy)
    await press('.sp-back-card')
    await el('.sp-preview[aria-busy=false] canvas').waitFor()
    assert.match((await el('.sp-preview canvas').getAttribute('aria-label')) ?? '', /我眼中的媒體/)
    await page.getByRole('button', { name: '回比對' }).click()
    await el('.sp-preview').waitFor({ state: 'detached' })
    await el('.friend-result table').waitFor()
    assert.match(await el('.friend-result').innerText(), /立場卡/)
    await verifyEscape('.tp-button', copy)
    await press('.tl-bar button')
    await press('.pl-compare')
    await el('#sp-pasted').fill(tierCopy.replace(/^/gm, '21:34 小芳：'))
    assert.equal(await el('#sp-pasted').inputValue(), tierCopy)
    assert.match(await el('.friend-result').innerText(), /評價卡/)
    await verifyReply(tierCopy, '評價卡')
    // A busy browser can defer PNG encoding. The finished canvas must
    // already be usable for inspection and download.
    if (width === 1024)
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
        Object.defineProperty(navigator, 'share', { value: async () => {}, configurable: true })
        const encode = HTMLCanvasElement.prototype.toBlob
        HTMLCanvasElement.prototype.toBlob = function () {
          HTMLCanvasElement.prototype.toBlob = encode
          document.body.dataset.deferred = 'yes'
        }
      })
    await press('.sp-back-card')
    await el('.tl-preview .tl-zoom:enabled').waitFor()
    assert.match(await el('.tl-preview').innerText(), /已評的 4 家/)
    if (width === 1024) {
      assert.equal(await el('body').getAttribute('data-deferred'), 'yes')
      assert.equal(await el('.tl-preview .pl-main').isEnabled(), true)
      await page.evaluate(() => {
        Reflect.deleteProperty(navigator, 'canShare')
        Reflect.deleteProperty(navigator, 'share')
      })
    }
    await page.keyboard.press('Escape')
    await el('.tl-preview').waitFor({ state: 'detached' })
    assert.match(await el('.friend-result').innerText(), /評價卡/)
    await press('.friend-fold')
    await el('dialog').waitFor({ state: 'detached' })
    assert.equal(await el('.pl-compare').innerText(), '繼續比對')
    await press('.pl-compare')
    assert.equal(await el('#sp-pasted').inputValue(), tierCopy)
    assert.match(await el('.friend-result').innerText(), /評價卡/)
    await press('.friend-reset')
    const nextCard = copy.replace(initial, next)
    await el('#sp-pasted').fill('14:32 小明：' + nextCard + '\n私人附言')
    assert.match(await el('.friend-score').innerText(), /已讀到 1 家\s*尚無共同媒體，補答一家就能比/)
    assert.equal(await el('.friend-first .rp-answer button').count(), 5)
    await press('.friend-first .rp-back')
    assert.equal(await el('.friend-first, .friend-result tbody').count(), 0)
    await press('.friend-more')
    assert.ok(
      await el('.friend-first .rp-answer button')
        .first()
        .evaluate((el) => el === document.activeElement),
    )
    await press('.friend-read')
    await el('.friend-report .pl-news').waitFor()
    assert.equal(await el('.friend-report .rp-back').innerText(), '回到比對')
    await page.keyboard.press('Escape')
    await el('.friend-report').waitFor({ state: 'detached' })
    assert.equal(await el('.friend-result tbody tr').count(), 0)
    await press('.friend-read')
    await press('.friend-report .rp-answer button:last-child')
    await el('.friend-report').waitFor({ state: 'detached' })
    assert.equal(await el('.friend-result tbody tr').count(), 1)
    assert.equal(await el('.friend-result tbody td').first().innerText(), '明顯偏綠')
    assert.equal(await el('.friend-result tbody td').last().innerText(), '明顯偏藍')
    if (width === 1024) {
      await press('.sp-back-card')
      await page.getByRole('button', { name: '署名', exact: true }).click()
      await el('.sp-author input').fill('我的署名')
      await press('.sp-back-compare')
      await el('.friend-result').waitFor()
      await clearCard()
      await el('.pl-resume[data-confirm=true]:focus').waitFor()
      assert.equal(await el('.pl-caption').innerText(), '離開將清除署名')
      assert.equal(await el('.sp-author input').inputValue(), '我的署名')
      await el('.friend-result').focus()
      await el('.friend-close[data-confirm=false]').waitFor()
      assert.equal(await el('#sp-pasted').inputValue(), nextCard)
      await page.keyboard.press('Escape')
      await el('.pl-resume[data-confirm=true]:focus').waitFor()
      assert.equal(await el('.pl-caption').innerText(), '離開將清除署名')
    }
    await verifyEscape('.pl-compare', nextCard)
    assert.notEqual(await visibleName(), next)
    assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /已填 2 家/)
    await press('.pl-feedback .pl-link')
    assert.equal(await visibleName(), next)
    await press('.pl-compare')
    assert.equal(await el('#sp-pasted').inputValue(), '')
    const extra = await page.evaluate(() =>
      JSON.parse(document.getElementById('play-data')!.textContent!)
        .rows.slice(4, 6)
        .map((m: { name: string }) => m.name),
    )
    const friends = ['Lean · 從夯到拉 · 2 家', ...extra.map((name: string) => name + '　人上人')].join('\n')
    await el('#sp-pasted').fill(friends)
    // Use exact intervals without relying on the speed of the test device.
    for (const delta of [390, 260, 130, 0]) {
      await el('.friend-first .rp-answer button')
        .first()
        .evaluate((button, time) => {
          button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
          const event = new MouseEvent('click', { bubbles: true, detail: 1 })
          Object.defineProperty(event, 'timeStamp', { value: time })
          button.dispatchEvent(event)
        }, 1000 - delta)
    }
    assert.equal(await el('.friend-result tbody tr').count(), 1)
    assert.ok(!(await el('.friend-result table').innerText()).includes(extra[1]))
    assert.ok((await el('.friend-first strong').innerText()).includes(extra[1]))
    const firstAnswer = el('.friend-first .rp-answer button').first()
    await firstAnswer.press('ArrowRight')
    assert.equal(
      await el('.friend-first .rp-answer button:nth-child(2)').evaluate((b) => b === document.activeElement),
      true,
    )
    await page.keyboard.press('End')
    assert.equal(
      await el('.friend-first .rp-answer button:last-child').evaluate((b) => b === document.activeElement),
      true,
    )
    await page.keyboard.press('Enter')
    assert.ok((await el('.friend-result tbody th').first().innerText()).includes(extra[1]))
    assert.equal(await el('.friend-result tbody tr').count(), 2)
    assert.equal(await el('.friend-first').count(), 0)
    const unmodified = await el('#sp-pasted').inputValue()
    await press('.friend-reset')
    await el('#sp-pasted').evaluate((field) => {
      const data = new DataTransfer()
      data.setData('text/plain', '字'.repeat(8001))
      field.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    })
    assert.match(await el('.friend-score').innerText(), /8,000/)
    await press('.friend-reset')
    await el('#sp-pasted').evaluate((field) => {
      const data = new DataTransfer()
      data.items.add(new File([], 'poster.png', { type: 'image/png' }))
      field.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    })
    assert.match(await el('.friend-score').innerText(), /圖片無法比對/)
    assert.equal(await el('#sp-pasted').inputValue(), '')
    assert.equal(await el('.friend-copy').count(), 0)
    await page.keyboard.press('Escape')
    await el('.friend-result table').waitFor()
    assert.equal(await el('#sp-pasted').inputValue(), unmodified)
    await clearCard()
    await el('dialog').waitFor({ state: 'detached' })
    assert.equal(await el('.pl-compare').innerText(), '和朋友比')
    // Returning from an edit must skip an outlet just rated via friend comparison.
    await press('.pl-progress')
    await press(mobile ? 'dialog .pl-pick' : '.pl-directory .pl-pick')
    await press('.pl-compare')
    await el('#sp-pasted').fill(copy.replace(initial, next))
    await press('.friend-first .rp-answer button')
    await clearCard()
    await el('dialog').waitFor({ state: 'detached' })
    await press('.pl-back')
    assert.notEqual(await visibleName(), next)
    assert.equal(await el('.pl-clear').count(), 0)
    await press('.pl-compare')
    const yahoo = await page.evaluate(
      () =>
        JSON.parse(document.getElementById('play-data')!.textContent!).rows.find(
          (m: { id: string }) => m.id === 'yahoo',
        ).name,
    )
    await el('#sp-pasted').fill(copy.replace(initial, yahoo))
    await el('.friend-first strong').waitFor()
    assert.match(await el('.friend-first strong').innerText(), /只評 Yahoo 自製稿/)
    await page.keyboard.press('Escape')
    await el('dialog').waitFor({ state: 'detached' })
    // A mixed chart has both single wordmarks and a multi-column row.
    await press('.pl-tier')
    await press('.tl-share')
    await press('.tl-zoom')
    await press('.sp-scale')
    assert.equal(await el('.sp-pan[data-zoom=true]').evaluate((box) => box.scrollLeft), 0)
    if (width === 1440) {
      // A stationary pointer must keep hitting the same answer, never
      // the report button or skip control as comparison rows appear.
      await page.reload()
      for (const tier of [false, true]) {
        if (tier) await press('.pl-tier')
        await el(tier ? '.tl-target' : '.slide-scale button')
          .first()
          .press('Enter')
        await press(tier ? '.tp-button' : '.pl-compare')
        const lines = (await el('#sp-copy').inputValue()).split('\n')
        const names = await page.evaluate(() =>
          JSON.parse(document.getElementById('play-data')!.textContent!)
            .rows.slice(1, 10)
            .map((row: { name: string }) => row.name),
        )
        lines[0] = lines[0].replace('1 家', '10 家')
        lines.splice(tier ? 2 : 3, 0, ...names.map((name: string) => name + (tier ? '　夯' : '　稍偏藍')))
        const pasted = lines.join('\n')
        await el('textarea:not([readonly])').fill(pasted)
        const button = el('.friend-first .rp-answer button').nth(2)
        const rect = (await button.boundingBox())!
        for (let n = 1; n < 10; n++) {
          assert.ok(Math.abs((await button.boundingBox())!.y - rect.y) <= 1)
          assert.equal(
            await button.evaluate((b) => {
              const r = b.getBoundingClientRect()
              return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
            }),
            true,
          )
          // A growing table cannot squeeze out or cover the next wordmark.
          const mark = el('.friend-first .friend-mark img')
          if (height >= 560 && (await mark.count())) {
            assert.ok(
              await mark.evaluate((img) => {
                const rect = img.getBoundingClientRect()
                return (
                  rect.height >= 40 &&
                  [1, rect.height - 1].every(
                    (dy) => document.elementFromPoint(rect.left + rect.width / 2, rect.top + dy) === img,
                  )
                )
              }),
            )
          }
          if (n === 9) {
            // The edit cell can move under the final reply key on short screens.
            // Simulate further taps at the same position after that layout change.
            await button.evaluate((key) => {
              const b = key.getBoundingClientRect()
              const tap = (control: Element, time: number) => {
                const event = new MouseEvent('click', {
                  bubbles: true,
                  detail: 1,
                  clientX: b.left + b.width / 2,
                  clientY: b.top + b.height / 2,
                })
                Object.defineProperty(event, 'timeStamp', { value: time })
                control.dispatchEvent(event)
              }
              const now = performance.now() + 300
              tap(key, now)
              queueMicrotask(() => {
                const edit = document.querySelectorAll('.friend-edit')[1]
                tap(edit, now + 130)
                tap(edit, now + 260)
                // The second click can instead land on the dialog backdrop
                // when the completed comparison is shorter than the replies.
                tap(edit.closest('dialog')!, now + 580)
              })
            })
            assert.equal(await el('.friend-first').count(), 0)
            assert.equal(await el('.friend-undo').innerText(), '撤銷')
            assert.equal(await el('.friend-outlet:has(.friend-undo) img').count(), 0)
            assert.equal(await el('.friend-outlet img').count(), n)
            assert.ok((await el('.friend-outlet:has(.friend-undo)').innerText()).includes(names[n - 1]))
          } else await button.press('Enter')
          assert.equal(await el('.friend-result tbody tr').count(), n + 1)
          if (n === 3) {
            // Correct the first of three replies without giving up the
            // pasted card, revealing the next choice, or moving the keys.
            const earlier = el('.friend-edit').and(
              page.getByRole('button', {
                name: '改答' + names[0] + '，' + (tier ? '人上人' : '多方並陳'),
                exact: true,
              }),
            )
            const before = await el('#sp-copy').inputValue()
            const next = await el('.friend-first strong').innerText()
            await earlier.click()
            assert.ok((await el('.friend-first strong').innerText()).includes(names[0]))
            assert.equal(await button.getAttribute('aria-pressed'), 'true')
            await press('.friend-read')
            assert.equal(
              await el('.friend-report .rp-answer button').nth(2).getAttribute('aria-pressed'),
              'true',
            )
            await press('.friend-report .rp-back')
            await el('.friend-read:focus').waitFor()
            await page.keyboard.press('Escape')
            assert.equal(await el('#sp-copy').inputValue(), before)
            await earlier.click()
            assert.ok(Math.abs((await button.boundingBox())!.y - rect.y) <= 1)
            await el('.friend-first .rp-answer button').last().press('Enter')
            assert.equal(await el('.friend-first strong').innerText(), next)
            assert.equal(await el('textarea:not([readonly])').inputValue(), pasted)
            assert.equal(await el('.friend-result tbody tr').count(), n + 1)
            assert.ok(
              (await el('#sp-copy').inputValue()).includes(names[0] + '　' + (tier ? '拉完了' : '明顯偏綠')),
            )
            await press('.friend-undo')
            assert.equal(await el('#sp-copy').inputValue(), before)
            assert.equal(await el('.friend-first strong').innerText(), next)
          }
          if (n === 1 || n === 9) {
            const previousReply = await el('#sp-copy').inputValue()
            await press('.friend-undo')
            assert.equal(await el('.friend-result tbody tr').count(), n)
            assert.equal(await el('textarea:not([readonly])').inputValue(), pasted)
            assert.ok((await el('.friend-first strong').innerText()).includes(names[n - 1]))
            assert.ok(Math.abs((await button.boundingBox())!.y - rect.y) <= 1)
            await button.press('Enter')
            assert.equal(await el('#sp-copy').inputValue(), previousReply)
          }
        }
        // Keep the same outlet under the pointer after committing an edit
        // and undoing it, not only while the reply keys are open.
        const order = () =>
          el('.friend-edit').evaluateAll((buttons) =>
            buttons.map((b) => b.getAttribute('aria-label')!.split('，')[0]),
          )
        const listed = await order()
        const comparison = async () => ({
          card: await el('#sp-copy').inputValue(),
          score: await el('.friend-score strong').innerText(),
          gaps: await el('.friend-breakdown b').allTextContents(),
        })
        const edits = []
        for (const index of [2, 6]) {
          const before = await comparison()
          edits.push({ index, before })
          const row = el('.friend-edit').nth(index)
          await row.evaluate((b) => b.scrollIntoView({ block: 'center' }))
          const top = (await row.boundingBox())!.y
          await row.click()
          // Match the friend so both games change their difference counts.
          await el('.friend-first .rp-answer button')
            .nth(tier ? 0 : 1)
            .press('Enter')
          assert.notEqual((await comparison()).score, before.score)
          assert.deepEqual(await order(), listed)
          assert.ok(Math.abs((await row.boundingBox())!.y - top) <= 1)
        }
        await press('.sp-back-card')
        await press('.sp-back-compare')
        for (const { index, before } of edits.reverse()) {
          assert.equal(await el('.friend-result tbody tr').nth(index).locator('.friend-undo').count(), 1)
          await press('.friend-undo')
          assert.deepEqual(await comparison(), before)
          assert.deepEqual(await order(), listed)
          assert.ok(
            await el('.friend-edit')
              .nth(index)
              .evaluate((b) => b === document.activeElement),
          )
        }
        // Cancel a bad replacement without throwing away the current reply or its undo stack.
        const saved = await comparison()
        await press('.friend-reset')
        await el('textarea:not([readonly])').fill('不是文字卡')
        await press('.friend-cancel')
        assert.deepEqual(await comparison(), saved)
        // The last blind reply is next, but a fresh paste starts a new history.
        assert.match((await el('.friend-undo').getAttribute('aria-label'))!, /^撤銷剛補答的/)
        await press('.friend-reset')
        await el('textarea:not([readonly])').fill(pasted)
        assert.equal(await el('.friend-undo').count(), 0)
        await page.keyboard.press('Escape')
        await el('dialog').waitFor({ state: 'detached' })
      }
    }
    if (width === 1024) {
      await page.reload()
      for (let i = 0; i < 15; i++)
        await el('.slide-scale button')
          .nth(i % 5)
          .press('Enter')
      await press('.pl-compare')
      const own = await el('#sp-copy').inputValue()
      await el('#sp-pasted').fill(own)
      await el('.friend-breakdown[data-more]').waitFor()
      const pageDown = el('.friend-page')
      for (let i = 0; i < 5 && (await pageDown.isVisible()); i++) {
        const before = await el('dialog').evaluate((d) => d.scrollTop)
        await press('.friend-page')
        // The scroll listener updates data-more on the next frame.
        await page.waitForFunction((previous) => {
          const footer = document.querySelector('.friend-breakdown')!
          const table = document.querySelector('.friend-result table')!
          const more = table.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1
          return footer.closest('dialog')!.scrollTop > previous && footer.hasAttribute('data-more') === more
        }, before)
      }
      await pageDown.waitFor({ state: 'hidden' })
      await el('.friend-result').press('Home')
      await pageDown.waitFor()
      await el('.friend-result').press('End')
      await el('.friend-breakdown:not([data-more])').waitFor()
      assert.ok(
        await el('.friend-edit')
          .last()
          .evaluate(
            (button) =>
              button.getBoundingClientRect().bottom <=
              document.querySelector('.friend-breakdown')!.getBoundingClientRect().top + 1,
          ),
      )
      await press('.friend-reset')
      const lines = own.split('\n')
      const extras = await page.evaluate(() =>
        JSON.parse(document.getElementById('play-data')!.textContent!)
          .rows.slice(20, 22)
          .map((r: { name: string }) => r.name),
      )
      lines[0] = lines[0].replace('15 家', '17 家')
      lines.splice(17, 0, ...extras.map((name: string) => name + '　多元'))
      await el('#sp-pasted').fill(lines.join('\n'))
      await el('.friend-first .rp-answer button:focus').waitFor()
      // While inspecting our own long card we must still be able to read
      // the table heading and choose an answer without overlapping it.
      await press('.sp-manual')
      const head = (await el('.friend-result thead').boundingBox())!
      const keys = (await el('.friend-first').boundingBox())!
      assert.ok(head.y + head.height <= keys.y)
      await press('.sp-manual')
      await el('.friend-result').focus()
      // A page must not scroll rows from behind the reply bar to behind the sticky header.
      for (const direction of ['PageDown', 'PageUp']) {
        const seen = new Set<number>()
        for (let i = 0; i < 5; i++) {
          const rows = await el('.friend-result').evaluate((box) => {
            const top = box.querySelector('thead')!.getBoundingClientRect().bottom
            const bottom = box.querySelector('.friend-first')!.getBoundingClientRect().top
            return Array.from(box.querySelectorAll('tbody tr')).flatMap((r, n) => {
              const rect = r.getBoundingClientRect()
              return rect.top >= top - 1 && rect.bottom <= bottom + 1 ? [n] : []
            })
          })
          const button = el('.friend-copy')
          assert.ok(
            await button.evaluate((el) => {
              const r = el.getBoundingClientRect()
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            }),
          )
          for (const n of rows) seen.add(n)
          await page.keyboard.press(direction)
        }
        assert.equal(seen.size, 15)
      }
      const edge = el('.friend-result tbody .friend-edit').first()
      await edge.press('End')
      const atEnd = await el('dialog').evaluate((d) => d.scrollTop)
      assert.ok(atEnd > 0)
      await page.keyboard.press('Tab')
      await el('.friend-read:focus').waitFor()
      assert.equal(await el('dialog').evaluate((d) => d.scrollTop), atEnd)
      await page.keyboard.press('Home')
      assert.equal(await el('dialog').evaluate((d) => d.scrollTop), 0)
      // Cancelling a correction must not jump from a later row to the
      // beginning of the sheet or turn the next Enter into a new reply.
      const editRow = el('.friend-edit').nth(11)
      await editRow.evaluate((b) => b.scrollIntoView({ block: 'center' }))
      const editedAt = await el('dialog').evaluate((d) => d.scrollTop)
      assert.ok(editedAt > 0)
      for (const method of ['Escape', '取消', '原答']) {
        await editRow.click()
        await el('.friend-first [aria-pressed=true]:focus').waitFor()
        if (method === '取消') await press('.friend-first .rp-back')
        else await page.keyboard.press(method === 'Escape' ? 'Escape' : 'Enter')
        assert.ok(await editRow.evaluate((b) => b === document.activeElement))
        assert.equal(await el('dialog').evaluate((d) => d.scrollTop), editedAt)
      }
      await el('dialog').evaluate((d) => (d.scrollTop = 0))
      await el('.friend-read').focus()
      await page.keyboard.press('PageDown')
      const readAt = await el('dialog').evaluate((box) => box.scrollTop)
      assert.ok(readAt > 0)
      await page.keyboard.press('Tab')
      await el('.friend-read:focus').waitFor()
      assert.equal(await el('dialog').evaluate((box) => box.scrollTop), readAt)
      await page.keyboard.press('Enter')
      await el('.friend-report').waitFor()
      await page.keyboard.press('Escape')
      await el('.friend-report').waitFor({ state: 'detached' })
      await el('.friend-read:focus').waitFor()
      for (const from of ['.friend-reset', '.friend-first .rp-answer button']) {
        await el(from).first().focus()
        await page.keyboard.press('PageDown')
        await el('.friend-result:focus').waitFor()
        await page.keyboard.press('Space')
        assert.equal(await el('tbody tr').count(), 15)
        assert.ok((await el('.friend-first strong').innerText()).includes(extras[0]))
      }
      for (const from of ['.friend-reset', '.friend-first .rp-answer button']) {
        await el(from).first().focus()
        await el('.friend-result').hover()
        await page.mouse.wheel(0, 260)
        await el('.friend-result:focus').waitFor()
        await page.keyboard.press('Space')
        assert.equal(await el('tbody tr').count(), 15)
      }
      const offset = await el('dialog').evaluate((d) => (d.scrollTop = d.scrollHeight))
      const position = await el('dialog').evaluate((d) => d.scrollTop)
      assert.ok(position > 0 && position < offset)
      await press('.friend-first .rp-back')
      assert.ok((await el('.friend-first strong').innerText()).includes(extras[1]))
      assert.ok(Math.abs((await el('dialog').evaluate((d) => d.scrollTop)) - position) <= 1)
      await press('.sp-back-card')
      await el('.sp-preview[aria-busy=false]').waitFor()
      await el('.sp-back-compare').waitFor()
      assert.ok(await el('.sp-friends summary').isHidden())
      await page.getByRole('button', { name: '回比對' }).click()
      await el('.friend-result:focus').waitFor()
      assert.ok(Math.abs((await el('dialog').evaluate((d) => d.scrollTop)) - position) <= 1)
      // A report is a nested dialog. Its toggle must not reopen the outer comparison
      // or refocus its first result when returning from the other game.
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
      await press('.pl-tier')
      await press('.tp-button')
      await el('#tp-pasted').fill(lines.join('\n'))
      await el('.friend-first .rp-answer button:focus').waitFor()
      const sheet = el('dialog.tl-sheet')
      const bottom = await sheet.evaluate((d) => {
        d.scrollTop = d.scrollHeight
        return d.scrollTop
      })
      assert.ok(bottom > 0)
      await press('.friend-read')
      await press('.friend-report .rp-back')
      await el('.friend-report').waitFor({ state: 'detached' })
      await el('.friend-read:focus').waitFor()
      assert.ok(Math.abs((await sheet.evaluate((d) => d.scrollTop)) - bottom) <= 1)
      await page.keyboard.press('Escape')
      await el('dialog').waitFor({ state: 'detached' })
    }
    if (width === 390) {
      await page.reload()
      // Even with no stance answers the other game's first reply
      // immediately has its own poster. Cancellation must keep Share.
      await press('.pl-compare')
      await el('#sp-pasted').fill(tierCopy)
      await press('.friend-first .rp-answer button')
      await page.evaluate(() => {
        Object.defineProperties(navigator, {
          canShare: { configurable: true, value: () => true },
          share: {
            configurable: true,
            value: async () => {
              throw new DOMException('test', document.body.dataset.shareFailure)
            },
          },
        })
        document.body.dataset.shareFailure = 'AbortError'
      })
      await press('.sp-back-card')
      const sendImage = page.getByRole('button', { name: '分享圖片', exact: true })
      await sendImage.tap()
      assert.ok(await sendImage.isVisible())
      await page.evaluate(() => (document.body.dataset.shareFailure = 'NotAllowedError'))
      await sendImage.tap()
      await sendImage.waitFor({ state: 'hidden' })
      assert.equal((await el('.tl-preview .pl-main').innerText()).trim(), '下載圖片')
      await page.keyboard.press('Escape')
      await el('.friend-result table').waitFor()
      await page.reload()
      await press('.slide-scale button')
      await press('.pl-tier')
      await press('.tl-target')
      await press('.tp-button')
      const friend = ['Lean · 從夯到拉 · 2 家', initial + '　頂級', next + '　夯'].join('\n')
      await el('#tp-pasted').fill('10:00 小明：' + friend + '\n私人附言')
      await press('.sp-back-card')
      await el('.sp-back-compare').waitFor()
      assert.ok(
        await el('.sp-back-compare').evaluate((el) => {
          const style = getComputedStyle(el)
          return style.color !== style.backgroundColor
        }),
      )
      await page.getByRole('button', { name: '回比對' }).click()
      await el('.friend-first').waitFor()
      assert.equal(await el('.friend-result tbody tr').count(), 1)
      await press('.sp-back-card')
      await press('.tl-sheet .pl-resume')
      await el('.tl-target').first().press('Enter')
      assert.equal(await el('.tp-button').innerText(), '繼續比對')
      await press('.tp-button')
      assert.equal(await el('.friend-result tbody tr').count(), 2)
      assert.doesNotMatch(await el('#tp-pasted').inputValue(), /10:00|小明|私人附言/)
      await page.getByRole('button', { name: '改答' + initial + '，夯', exact: true }).click()
      await el('.friend-first .rp-answer button').nth(1).press('Enter')
      await tapBackdrop()
      await el('dialog').waitFor({ state: 'detached' })
      assert.equal(await el('.tl-dock [role=status]').innerText(), initial + '，頂級')
      assert.equal(await el('.tl-undo').getAttribute('aria-label'), '撤銷，' + initial)
      assert.equal(await el('.tp-button').innerText(), '繼續比對')
      await press('.tp-button')
      await press('.friend-fold')
      await el('dialog').waitFor({ state: 'detached' })
      await press('.tp-button')
      assert.equal(await el('.friend-result tbody tr').count(), 2)
      await clearCard()
      await el('dialog').waitFor({ state: 'detached' })
      assert.equal(await el('.tp-button').innerText(), '和朋友比')
      await press('.tl-return .pl-icon')
      assert.ok(await page.getByRole('button', { name: '清除全部草稿' }).isVisible())
      assert.ok(await page.getByRole('button', { name: '清除立場草稿' }).isVisible())
      await page.getByRole('button', { name: '清除評價草稿' }).click()
      const destructive = page.getByRole('button', { name: /確定清除/ })
      await destructive.evaluate((b) => {
        const doubleTap = new MouseEvent('click', { bubbles: true, detail: 2 })
        Object.defineProperty(doubleTap, 'timeStamp', { value: 1 })
        b.dispatchEvent(doubleTap)
      })
      assert.ok(await destructive.isVisible())
      await page.waitForTimeout(260)
      await destructive.click()
      assert.equal(await el('.tl-dock [role=status]').innerText(), '已清除評價草稿')
      assert.equal(await el('.pl-cleared').innerText(), '已清除評價草稿')
      assert.equal(await el('.tl-members button').count(), 0)
      await press('.tl-bar button')
      assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /已填 1 家/)
    }
    if (width === 320) {
      // After a final answer, the previous key position must not expose
      // a different outlet's edit button between slow follow-up taps.
      for (const tier of [false, true]) {
        await page.reload()
        if (tier) await el('.pl-tier').press('Enter')
        const choices = el(tier ? '.tl-target' : '.slide-scale button')
        for (let i = 0; i < 5; i++) await choices.nth(i).press('Enter')
        await el(tier ? '.tp-button' : '.pl-compare').press('Enter')
        const lines = (await el('#sp-copy').inputValue()).split('\n')
        const sixth = await page.evaluate(
          () => JSON.parse(document.getElementById('play-data')!.textContent!).rows[5].name as string,
        )
        lines[0] = lines[0].replace('5 家', '6 家')
        lines.splice(tier ? 6 : 7, 0, sixth + (tier ? '　頂級' : '　稍偏藍'))
        await el('textarea:not([readonly])').fill(lines.join('\n'))
        const key = el('.friend-first .rp-answer button').nth(3)
        const { x, y, width: w, height: h } = (await key.boundingBox())!
        const tapAgain = () => page.touchscreen.tap(x + w / 2, y + h / 2)
        await tapAgain()
        await el('.friend-breakdown').waitFor()
        const original = await el('#sp-copy').inputValue()
        for (let i = 0; i < 2; i++) {
          await page.waitForTimeout(330)
          assert.ok(
            await page.evaluate(
              ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.friend-breakdown'),
              [x + w / 2, y + h / 2],
            ),
          )
          await tapAgain()
        }
        assert.equal(await el('#sp-copy').inputValue(), original)
        assert.equal(await el('.friend-first').count(), 0)
        await el('.friend-edit').first().tap()
        await el('.friend-first').waitFor()
      }
    }
    assert.equal(requests.length, 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    console.log(width, '查報導、離線搜尋與跨玩法草稿通過')
    await page.close()
  }
} finally {
  await browser.close()
}
