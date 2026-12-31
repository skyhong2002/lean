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
const channels = { cna: [{ youtubeId: 'UC7ymKGCl6EVLh7z6sq7TBZA', title: '中央社', id: '1346' }] }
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
    await page.addInitScript(() => {
      let text = ''
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (value: string) => {
            text = value
          },
          readText: async () => text,
        },
      })
    })
    let provider: 'google' | 'password' | null = null
    let failed = false
    let active = true
    let tierVotes = true
    let showReference = false
    let answers: Record<string, number> = {}
    const tierAnswers = Object.fromEntries(rows.slice(0, 20).map(({ id }, i) => [id, i % 5]))
    let revision = 0
    const changes: string[] = []
    const cards = new Map<string, { version: string; savedAt: number; answers: Record<string, number> }>()
    let privateWrites = 0
    let privateOnly = false
    let rejectSave = false
    let holdSave: Promise<void> | undefined
    let offline = false
    let ranked = [
      'yahoo',
      'cna',
      'pts',
      'mirror',
      'udn',
      'setn',
      'ltn',
      'mnews',
      'worldjournal',
      'epochtimes',
    ]
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.context().addCookies([{ name: 'logged-in', value: 'check-public-reads', url: origin }])
    await page.route('**/*', async (route) => {
      const request = route.request()
      const { origin: host, pathname } = new URL(request.url())
      const headers = await request.allHeaders()
      const cardRoute = /^\/api\/cards\/(scale|tiers)$/.test(pathname)
      if (
        host !== origin ||
        (request.method() !== 'GET' && pathname !== '/api/live/scale/mine' && !cardRoute) ||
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
            : { json: { rows, ranked, channels, month: '202611', fetchedAt: new Date().toISOString() } },
        )
      if (pathname === '/api/play/reports') {
        if (headers.cookie) errors.push('Report request received identity')
        const params = new URL(request.url()).searchParams
        const id = params.get('media')
        if (id !== 'cna') return route.fulfill({ json: {} })
        const publishedAt = new Date().toISOString()
        const story = {
          title: '立院討論' + (params.get('q') ?? '預算案'),
          publishedAt,
          url: 'https://article.invalid/cna',
          summary: '這是一則用來測試桌面與手機閱讀流程的摘要，並非實際新聞內容。',
          related: [
            { media: 'pts', title: '公視預算案對照', url: 'https://article.invalid/pts', publishedAt, shared: [] },
          ],
        }
        const feed = params.has('q') ? 'reference' : 'legislature'
        return route.fulfill({
          json: { [feed]: { articles: [story], fetchedAt: publishedAt } },
        })
      }
      if (cardRoute) {
        if (!provider || headers['x-lean-user'] !== provider || !headers.cookie) {
          errors.push('Invalid private card session: ' + request.method() + ' ' + pathname)
          return route.fulfill({ status: 401 })
        }
        const key = provider + pathname
        let publication: string | undefined
        if (request.method() === 'POST') {
          await holdSave
          if (rejectSave) return route.fulfill({ status: 503 })
          const body = request.postDataJSON()
          const publish = provider === 'google' && !privateOnly
          assert.deepEqual(Object.keys(body), publish ? ['answers', 'publish'] : ['answers'])
          assert.ok(Object.keys(body.answers).length)
          if (publish) {
            assert.equal(body.publish, LIVE_POLICY)
            publication = active ? 'included' : 'paused'
            if (active) {
              if (pathname.endsWith('/scale')) {
                answers = { ...answers, ...body.answers }
                revision++
              } else Object.assign(tierAnswers, body.answers)
            }
          }
          privateWrites++
          cards.set(key, { version: String(privateWrites), savedAt: Date.now(), answers: body.answers })
        } else if (request.method() === 'DELETE') {
          assert.equal(headers['x-lean-revision'], cards.get(key)?.version)
          cards.delete(key)
        }
        return route.fulfill({ json: { card: cards.get(key) ?? null, publication } })
      }
      if (pathname === '/api/live/tiers/mine' && provider === 'google') {
        assert.equal(headers['x-lean-user'], 'google')
        return route.fulfill({ json: { active, answers: tierAnswers, revision: 1 } })
      }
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
    async function checkNarrowSignature() {
      if (!mobile) return
      const thumbnailMatches = () =>
        q('.round-poster').evaluate((node) => {
          const source = node.querySelector('canvas')!
          const thumbnail = node.querySelector('img')!
          const sample = document.createElement('canvas')
          sample.width = Math.round(source.clientWidth * devicePixelRatio)
          sample.height = Math.round((sample.width * source.height) / source.width)
          const context = sample.getContext('2d')!
          context.imageSmoothingQuality = 'high'
          context.drawImage(source, 0, 0, sample.width, sample.height)
          return !thumbnail.hidden && thumbnail.src === sample.toDataURL()
        })
      await expect.poll(thumbnailMatches).toBe(true)
      await page.setViewportSize({ width, height: 312 })
      await expect(q('.poster-heading')).toBeInViewport({ ratio: 1 })
      await expect(q('.round-export input:focus')).toBeInViewport({ ratio: 1 })
      await expect(q('.round-export input:focus + small')).toBeInViewport({ ratio: 1 })
      await page.setViewportSize({ width, height: 568 })
      await expect.poll(thumbnailMatches).toBe(true)
    }
    const change = () =>
      page.evaluate(() => {
        window.dispatchEvent(new Event('lean-live-change'))
      })
    const escape = () => page.keyboard.press('Escape')
    const compare = async () => {
      if (mobile) await page.getByRole('button', { name: '開啟導覽選單' }).click()
      await page.getByRole('button', { name: '和朋友比' }).click()
    }
    await expect(q('.dh-message')).toContainText('還沒有評分')
    await expect(q('.dh-column')).toHaveCount(5)
    await expect(q('.dh-bar')).toHaveCount(0)
    await expect(q('.dh-total strong')).toHaveText('0')
    await expect(q('.dh-play')).toContainText('8 家')
    await expect(q('.dh-play')).toBeInViewport({ ratio: 1 })
    await expect(q('.dh-footer')).toBeVisible()
    await expect(q('.dh-mine')).toBeInViewport()
    await q('.dh-mine').click()
    await expect(q('.live-login')).toContainText('已提交的評分製圖或撤回')
    const modes = page.getByRole('group', { name: '圖卡與提交的玩法' })
    const scaleMode = modes.getByRole('button', { name: '媒體立場' })
    const tierMode = modes.getByRole('button', { name: '從夯到拉' })
    await expect(modes).toHaveCount(0)
    await expect(q('.dh-manage a[href="/previous/#/history"]')).toHaveCount(1)
    provider = 'google'
    await focus()
    await expect(q('.reader-profile')).toContainText('本機讀者')
    await expect(q('.dh-manage a[href="/previous/#/history"]')).toHaveCount(1)
    await expect(q('.live-archive a[href="/previous/#/withdraw"]')).toBeVisible()
    await expect(scaleMode).toHaveAttribute('aria-pressed', 'true')
    await expect(q('.reader-empty button')).toBeInViewport({ ratio: 1 })
    assert.ok(await q('.dh-dialog').evaluate(el => el.scrollWidth <= el.clientWidth))
    await tierMode.click()
    await expect(q('.live-sent > details > summary')).toContainText('20 家')
    await scaleMode.click()
    await expect(q('.reader-empty button')).toBeVisible()
    await expect(q('.live-sent')).toHaveCount(0)
    await q('.reader-empty button').click()
    await expect(q('.slide-card')).toBeVisible()
    await q('.dh-back').click()
    // An all-skipped round has no card. Start playing must reopen the chosen outlet.
    await q('.dh-grid button').first().click()
    const skippedName = await q('.slide-card strong').innerText()
    await q('.slide-skip').click()
    await expect(q('.round-title')).toContainText('已評 0 家，略過 1 家')
    await q('.dh-back').click()
    await q('.dh-mine').click()
    await q('.reader-empty button').click()
    await expect(q('.slide-card strong')).toHaveText(skippedName)
    assert.equal(privateWrites, 0)
    assert.deepEqual(changes, [])
    provider = null
    await page.goto(origin + '/')
    await q('.dh-method').click()
    await expect(q('.dh-guide')).toContainText('人少時')
    await expect(q('.dh-header .wordmark')).toBeVisible()
    await escape()
    await expect(q('.dh-header a[href="/auth/google"]')).toHaveCount(0)
    await q('.dh-pick').click()
    await expect(q('.dh-picklist button')).toHaveCount(8)
    await expect(q('.dh-picklist [aria-pressed=true]')).toHaveCount(8)
    await expect(q('.dh-picklist')).not.toContainText('Yahoo')
    await q('.dh-filters').getByRole('button', { name: '全部' }).click()
    await expect(q('.dh-picker .pl-main')).toBeEnabled()
    await page.getByRole('button', { name: '全選 ' + rows.length + ' 家' }).click()
    await expect(q('.dh-picklist [aria-pressed=true]')).toHaveCount(rows.length)
    await page.getByRole('button', { name: '恢復預設' }).click()
    await expect(q('.dh-picklist button')).toHaveCount(8)
    await page.getByRole('button', { name: '清空', exact: true }).click()
    await expect(q('.dh-picker .pl-main')).toBeDisabled()
    await q('.dh-filters').getByRole('button', { name: '全部' }).click()
    await page.getByRole('button', { name: '全選 ' + rows.length + ' 家' }).click()
    await expect(q('.dh-picklist [aria-pressed=true]')).toHaveCount(rows.length)
    await expect(q('.dh-picker .pl-main')).toContainText('玩這 ' + rows.length + ' 家')
    await q('.dh-picker input').fill('udn.com')
    await expect(q('.dh-picklist button').first()).toHaveAccessibleName(/聯合/)
    await q('.dh-picker input').fill('')
    await escape()
    await q('.dh-play').click()
    await expect(q('.pl-preview')).toHaveCount(0)
    await expect(q('.round-strip button')).toHaveCount(8)
    await expect(q('.pl-progress small')).toHaveText('0/8')
    if (mobile) {
      await expect(q('.pl-rail')).toHaveCount(0)
      await q('.slide-news').click()
      await expect(q('dialog .rp-story')).toContainText('預算案')
      await escape()
    } else {
      const rail = q('.pl-rail')
      const left = await q('.slide-deck').boundingBox()
      const right = await rail.boundingBox()
      assert(left && right && left.x + left.width < right.x)
      await expect(rail).toHaveAccessibleName('中央社的報導')
      await expect(q('.rp-others')).toContainText('公視預算案對照')
      await q('.rp-expand').click()
      await expect(q('.rp-abstract')).toContainText('測試桌面')
      await q('.rp-deskhead button').click()
      await expect(q('.pl-video a').last()).toHaveAttribute('href', /channelId=1346/)
      await q('.slide-news').click()
      const input = q('.pl-search-news input')
      await expect(input).toBeFocused()
      await input.fill('交通')
      await input.press('Enter')
      await expect(q('.rp-story')).toContainText('立院討論交通')
      await q('.pl-progress').click()
      await expect(q('dialog .pl-pick')).toHaveCount(8)
      await escape()
      await expect(q('.rp-story')).toContainText('立院討論交通')
      await expect(q('.slide-deck')).toBeInViewport({ ratio: 1 })
      assert.deepEqual(await q('.slide-deck').boundingBox(), left)
    }
    await expect(q('.slide-card strong')).toHaveText(rows[0].name)
    await expect(q('.slide-card strong')).not.toHaveClass('pl-sr')
    await expect(q('.slide-drag')).toBeVisible()
    await expect(q('.slide-scale [aria-checked=true]')).toHaveCount(0)
    await q('.slide-scale button').first().click()
    await expect(q('.slide-card strong')).toHaveText(rows[1].name)
    if (!mobile) {
      await expect(q('.pl-rail')).toHaveAccessibleName(rows[1].name + '的報導')
      await expect(q('.pl-rail .rp-story, .pl-rail .pl-video')).toHaveCount(0)
      await expect(q('.pl-rail .rp-empty')).toBeVisible()
    }
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('已評 1/8')
    await expect(q('.dh-total strong')).toHaveText('0')
    await q('.dh-mine').click()
    await expect(q('.dh-manage [data-scope=scale]')).toBeVisible()
    await expect(q('.live-submission a[href="/auth/google"]')).toBeVisible()
    provider = 'password'
    const passwordCard = page.waitForResponse(origin + '/api/cards/scale')
    await focus()
    await expect(q('.live-submission')).toContainText('切換目前登入的帳號')
    await expect(q('.live-submit')).toHaveCount(0)
    assert.equal((await passwordCard).status(), 200)
    provider = 'google'
    await focus()
    await expect(q('.live-risk')).toContainText('第一筆起即時公開')
    await expect(q('.live-risk')).toContainText('推知你的選擇')
    await expect(q('.live-submit')).toBeDisabled()
    assert.deepEqual(changes, [])
    await q('.tp-agree input').check()
    await tierMode.click()
    await expect(q('.live-sent > details > summary')).toContainText('20 家')
    await scaleMode.click()
    await expect(q('.tp-agree input')).not.toBeChecked()
    await expect(q('.live-submit')).toBeDisabled()
    await q('.tp-agree input').check()
    await q('.live-submit').click()
    await expect(q('.live-notice')).toContainText('已提交 1 家')
    await expect(q('.dh-total strong')).toHaveText('1')
    await expect(q('.dh-bar')).toHaveCount(0)
    await expect(q('.dh-track b')).toHaveText(['1', '0', '0', '0', '0'])
    await expect(q('.dh-total')).toContainText('單一媒體')
    await expect(q('.dh-single')).toHaveText('僅 1 筆')
    await expect(q('.dh-choice')).toHaveText('明顯偏藍')
    await expect(q('.dh-split')).toHaveCount(0)
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('lean-live-change', { detail: { kind: 'scale', source: 'poster' } }),
      )
    })
    await expect(q('.live-notice')).toBeEmpty()
    await q('.live-sent summary').click()
    await expect(q('.live-sent li')).toHaveCount(1)
    await q('.live-sent summary').click()
    await expect(q('.live-saved .round-poster canvas')).toHaveAccessibleName(/^匿名。.*我眼中的媒體/)
    if (mobile) {
      const buttons = q('.live-saved .pl-buttons button')
      await expect(buttons.first()).toBeEnabled()
      for (const button of await buttons.all()) {
        await expect(button).toBeInViewport({ ratio: 1 })
      }
    }
    await q('.live-saved .round-share').click()
    await q('.live-saved .sp-identity button').last().click()
    await q('.live-saved .sp-author input').fill('回訪者')
    await expect(q('.live-saved .round-poster canvas')).toHaveAccessibleName(/^回訪者/)
    await checkNarrowSignature()
    await expect(
      q(mobile ? '.live-saved .poster-heading' : '.live-saved .round-poster canvas'),
    ).toBeInViewport({ ratio: 0.98 })
    await q('.live-saved .pl-buttons button').last().click()
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      'https://lean.comeout.tw/#/play/scale/' + rows[0].id,
    )
    if (mobile) {
      await q('.live-saved .poster-zoom').tap()
      await expect(q('.sp-enlarged[open] canvas')).toBeVisible()
      await expect(q('.sp-pan')).toHaveAttribute('data-zoom', 'true')
      await expect(q('.sp-traffic-head span')).toHaveText(['網站流量', '占比估算', 'YT 觀看量'])
      await expect(q('.sp-traffic-head')).toBeInViewport({ ratio: 1 })
      // Both percentages belong to the middle 896 design pixels.
      assert.ok(await q('.sp-pan').evaluate((area) => {
        const view = area.getBoundingClientRect()
        const image = area.querySelector('canvas')!.getBoundingClientRect()
        return image.width > view.width * 1.25 &&
          image.left + (image.width * 152) / 1200 >= view.left - 1 &&
          image.left + (image.width * 1048) / 1200 <= view.right + 1
      }))
      await q('.sp-scale').tap()
      await expect(q('.sp-pan')).toHaveAttribute('data-zoom', 'false')
      await expect(q('.sp-traffic-head')).toHaveCount(0)
      await escape()
    }
    await q('.live-saved .round-share').click()
    const saved = page.waitForEvent('download')
    await q('.live-saved .pl-buttons button').first().click()
    const savedFile = await saved
    assert.equal((await readFile(await savedFile.path())).readUInt32BE(0), 0x89504e47)
    await savedFile.delete()
    assert.deepEqual(changes, ['POST'])
    provider = null
    await page.evaluate(() => {
      const port = new BroadcastChannel('lean-session')
      port.postMessage('changed')
      port.close()
    })
    await expect(q('.live-submission a[href="/auth/google"]')).toBeVisible()
    await expect(q('.live-sent')).toHaveCount(0)
    await expect(q('.live-saved .round-poster canvas')).toHaveCount(0)
    await escape()
    const initial = q('.dh-splits summary .pl-initial').first()
    await expect(initial).toBeVisible()
    assert.equal(await initial.evaluate((el) => getComputedStyle(el).marginLeft), '0px')
    await q('.dh-splits summary').first().click()
    await expect(q('.dh-splits dd')).toHaveText(['1 筆', '0 筆', '0 筆', '0 筆', '0 筆'])
    active = false
    provider = 'google'
    await focus()
    await expect(q('.dh-header .dh-identity')).toHaveCount(1)
    await q('.dh-mine').click()
    await expect(scaleMode).toHaveAttribute('aria-pressed', 'true')
    await expect(q('.live-submission')).toContainText('暫停收件')
    page.on('dialog', (d) => d.accept())
    await q('.live-withdraw').click()
    await expect(q('.dh-total strong')).toHaveText('0')
    await expect(q('.dh-message')).toContainText('仍可試玩')
    await escape()
    assert.deepEqual(changes, ['POST', 'DELETE'])
    assert.equal(privateWrites, 0)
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
    await expect(q('.dh-bar,.dh-split')).toHaveCount(0)
    await expect(q('.dh-single')).toHaveText('僅 2 筆')
    await expect(q('.dh-choice')).toHaveCount(0)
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
    await expect(q('.tl-upcoming')).toBeVisible()
    if (mobile) {
      await expect(q('.pl-rail')).toHaveCount(0)
      await q('.tl-news').click()
      await expect(q('dialog .rp-levels button')).toHaveCount(5)
      await escape()
    }
    if (!mobile) {
      const first = await q('.rp-deskhead strong').innerText()
      await expect(q('.tl-current')).toHaveAccessibleName(new RegExp(first))
      await page.setViewportSize({ width: 960, height: 600 })
      const hand = await q('.tl-hand').boundingBox()
      const board = await q('.tl-board').boundingBox()
      const rail = await q('.pl-rail').boundingBox()
      assert(hand && board && rail && hand.y + hand.height <= board.y && board.x + board.width < rail.x)
      assert.equal(hand.x, board.x)
      const prompt = await q('.tl-instruction').boundingBox()
      assert(prompt && prompt.y + prompt.height < hand.y + hand.height)
      const lastLevel = await q('.tl-target').last().boundingBox()
      const tools = await q('.tl-tools').boundingBox()
      assert(lastLevel && tools && lastLevel.height >= 44 && lastLevel.y + lastLevel.height <= tools.y)
      await expect(q('.tl-actions')).toBeInViewport({ ratio: 1 })
      await q('.tl-news').click()
      await expect(q('.pl-search-news input')).toBeFocused()
      await page.keyboard.type('123')
      await expect(q('.pl-search-news input')).toHaveValue('123')
      await escape()
      await page.setViewportSize({ width: 820, height: 820 })
      await expect(q('.pl-rail')).toHaveCount(0)
      await page.setViewportSize({ width, height: 820 })
      await expect(q('.rp-deskhead strong')).toHaveText(first)
      // Empty row space can turn into an edit control after a rating.
      // Hit-test on each click to exercise both the capture and target guards.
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
      await expect(q('.rp-deskhead strong')).not.toHaveText(first)
      const nextName = await q('.rp-deskhead strong').innerText()
      await expect(q('.tl-current')).toHaveAccessibleName(new RegExp(nextName))
      await expect(q('.tl-instruction')).toContainText('連點只算一次')
    } else {
      const upcoming = q('.tl-upcoming button').first()
      const nextName = (await upcoming.getAttribute('aria-label'))!.slice(2)
      await upcoming.tap()
      await expect(q('.tl-current')).toHaveAccessibleName(new RegExp(nextName))
      await expect(q('.tl-members button')).toHaveCount(0)
      await q('[data-level="1"] .tl-target').click()
      await expect(q('.tl-members button')).toHaveCount(1)
      await expect(q('.tl-members button')).toHaveAccessibleName(new RegExp(nextName))
    }
    tierVotes = false
    await page.goBack()
    await expect(q('.dh-message')).toContainText('還沒有評分')
    await expect(q('.dh-total strong')).toHaveText('0')
    const beforeComparing: number = privateWrites
    await compare()
    await expect(q('dialog[open] .friend-copy')).toContainText('複製評價卡 · 1 家')
    await expect(q('.tl-preview canvas')).not.toHaveAttribute('hidden')
    assert.equal(privateWrites, beforeComparing)
    await page.goBack()
    await expect(q('.tl-current')).toBeVisible()
    await expect(q('dialog[open]')).toHaveCount(0)
    await q('.tl-return .pl-link').first().click()
    await expect(q('.dh-play')).toContainText('已評 1/2')
    await expect(q('.dh-grid button')).toHaveCount(8)
    assert.equal(await overflow(), false)
    await page.getByRole('button', { name: '媒體立場', exact: true }).click()
    await q('.dh-directory input').fill('公視')
    await q('.dh-grid button').first().click()
    await expect(q('.slide-card strong')).toContainText('公視')
    await q('.slide-scale button').last().click()
    await expect(q('.round-end .round-list button')).toHaveCount(1)
    await expect(q('.round-poster canvas')).toBeVisible()
    await expect(q('.round-export .pl-buttons')).toBeVisible()
    await expect(q('.card-save')).toContainText('已儲存並計入公開統計')
    await expect(q('.round-tools [data-join] summary')).toContainText('管理公開評分')
    assert.deepEqual({ ...answers }, { pts: 4 })
    await q('.dh-back').click()
    await expect(q('.dh-total strong')).toHaveText('1')
    await q('.dh-mine').click()
    await q('.dh-current').click()
    await expect(q('.round-poster canvas')).toBeVisible()
    await q('.round-next').click()
    await expect(q('.slide-card')).toBeVisible()
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('6 家')
    await page.goto(origin + '/?invite#/play/tier/udn,cna')
    await expect(q('.dh-options button').last()).toHaveAttribute('aria-pressed', 'true')
    await expect(q('.dh-play')).toContainText('2 家')
    await q('.dh-play').click()
    await expect(q('.tl-current')).toBeVisible()
    await q('.tl-return .pl-link').last().click()
    await expect(q('.slide-card strong')).toContainText('聯合')
    await page.goto(origin + '/?scale#/play/scale/cna,udn')
    await q('.dh-play').click()
    await expect(q('.slide-card strong')).toContainText('中央')
    await expect(q('.slide-scale [aria-checked=true]')).toHaveCount(0)
    await page.goto(origin + '/?bad#/play/scale/cna,cna')
    await expect(q('.dh-launch')).toContainText('失效')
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
    await expect(q('.dh-total strong')).toHaveText('1')
    await q('.dh-ai summary').click()
    await expect(q('.dh-ai')).toContainText('sky-fast')
    await expect(q('.dh-ai strong')).toHaveText('全文 多方並陳')
    await q('.dh-ai article button').click()
    await expect(q('.slide-card strong')).toContainText('聯合')
    // A new invitation can arrive within the current tab, without a reload.
    // Only the invited outlets are shared. Previous answers stay in the draft.
    await page.goto(origin + '/?scoped#/play/scale/udn')
    const rateSet = async (tier: boolean) => {
      if (tier) await q('[data-level="1"] .tl-target').click()
      else await q('.slide-scale button').first().click()
      await expect(q('.round-poster canvas')).toBeVisible()
    }
    const checkInvite = async (kind: string, ids: string[]) => {
      await q('.round-export .pl-buttons button').last().click()
      const link = await page.evaluate(() => navigator.clipboard.readText())
      const canonical = rows
        .filter((m) => ids.includes(m.id))
        .map((m) => m.id)
        .join(',')
      assert.equal(link, 'https://lean.comeout.tw/#/play/' + kind + '/' + canonical)
    }
    for (const kind of ['scale', 'tier']) {
      const tier = kind === 'tier'
      if (tier)
        await page.evaluate(() => {
          location.hash = '#/play/tier/udn'
        })
      await expect(q('.dh-options button').nth(Number(tier))).toHaveAttribute('aria-pressed', 'true')
      await q('.dh-play').click()
      await rateSet(tier)
      await expect(q('.card-save')).toContainText('已儲存並計入公開統計')
      await expect(q('.live-risk, .tp-agree, .live-submit')).toHaveCount(0)
      assert.equal((tier ? tierAnswers : answers).udn, tier ? 1 : 0)
      await checkInvite(kind, ['udn'])
      await page.evaluate((k) => {
        location.hash = '#/play/' + k + '/cna'
      }, kind)
      await expect(q('.dh-deck button')).toHaveCount(1)
      await expect(q('.dh-deck button')).toHaveAccessibleName(/中央/)
      await q('.dh-play').click()
      await rateSet(tier)
      await checkInvite(kind, ['cna'])
      const cardKey = 'google/api/cards/' + (tier ? 'tiers' : 'scale')
      await expect.poll(() => cards.get(cardKey)?.answers).toEqual({ cna: tier ? 1 : 0 })
      await q('.round-export .pl-themes button').last().click()
      await expect(q('.round-poster canvas')).toBeVisible()
      await expect(q('.round-export .pl-buttons button').last()).toContainText('複製同題連結')
      await checkInvite(kind, ['udn', 'cna'])
      await expect.poll(() => Object.keys(cards.get(cardKey)!.answers).sort()).toEqual(['cna', 'udn'])
      await expect(q('.round-title')).toContainText('已評 2 家')
      await q('.round-edits > summary').click()
      const earlier = tier
        ? q('.tl-members button[data-outlet=udn]')
        : q('.round-list button').filter({ hasText: '聯合' })
      await earlier.click()
      await expect(q(tier ? '.tl-current' : '.slide-card strong')).toContainText('聯合')
      await (tier ? q('[data-level="3"] .tl-target') : q('.slide-scale button').nth(3)).click()
      await expect(q('.round-poster canvas')).toBeVisible()
      await expect(q('.round-title')).toContainText('已評 2 家')
      await q('.round-export .pl-themes button').first().click()
      await expect(q('.round-title')).toContainText('已評 1 家')
      await checkInvite(kind, ['cna'])
      await q('.round-export .pl-themes button').last().click()
      await checkInvite(kind, ['udn', 'cna'])
      if (!tier) {
        await q('.round-share').click()
        await expect(q('dialog[open]')).toHaveCount(0)
        await q('.sp-selection summary').click()
        await q('.sp-selection .pl-pick').filter({ hasText: '聯合' }).click()
        await q('.sp-done').click()
        await expect(q('.round-poster canvas')).toBeVisible()
        await checkInvite(kind, ['cna'])
        await expect.poll(() => cards.get(cardKey)?.answers).toEqual({ cna: 0 })
        const beforeSignature: number = privateWrites
        await q('.sp-identity button').last().click()
        await q('.sp-author input').fill('署名測試')
        await expect(q('.round-poster canvas')).toHaveAccessibleName(/署名測試/)
        await checkNarrowSignature()
        assert.equal(privateWrites, beforeSignature)
        await q('.round-share').click()
        await checkInvite(kind, ['cna'])
      } else {
        const canvas = q('.round-poster canvas')
        const background = () =>
          canvas.evaluate(
            (el: HTMLCanvasElement) => el.getContext('2d')!.getImageData(0, 0, 1, 1).data[0] < 128,
          )
        await expect(canvas).toHaveAccessibleName(/^匿名/)
        await expect.poll(background).toBe(mobile)
        await q('.tl-custom summary').click()
        await q('.tl-custom [aria-label="圖卡背景"] [aria-pressed=false]').click()
        await expect.poll(background).toBe(!mobile)
        await q('.tl-custom').getByRole('button', { name: '署名' }).click()
        await q('.tl-custom input').fill('署名測試')
        await expect(canvas).toHaveAccessibleName(/^署名測試/)
        await checkNarrowSignature()
        await checkInvite(kind, ['udn', 'cna'])
        await q('.tl-custom').getByRole('button', { name: '匿名' }).click()
        await expect(canvas).toHaveAccessibleName(/^匿名/)
        await q('.tl-custom summary').click()
      }
      const download = page.waitForEvent('download')
      await q('.round-export .pl-buttons button').first().click()
      const file = await download
      const png = await readFile(await file.path())
      assert.equal(png.readUInt32BE(0), 0x89504e47)
      assert.ok(png.readUInt32BE(16) >= 1000)
      await file.delete()
      await q('.round-edits > summary').click()
      await expect(q('.round-edits[open]')).toBeVisible()
      await q(tier ? '.tl-members button' : '.round-list button')
        .first()
        .click()
      await expect(q(tier ? '.tl-current' : '.slide-card')).toBeVisible()
    }
    // Previewing an unfinished round and editing a finished one must use
    // the same poster selection, even with answers left from earlier rounds.
    await page.goto(origin + '/?preview#/play/scale/udn')
    await q('.dh-play').click()
    await rateSet(false)
    await page.evaluate(() => {
      location.hash = '#/play/scale/cna,pts'
    })
    await expect(q('.dh-deck button')).toHaveCount(2)
    await q('.dh-play').click()
    await q('.slide-scale').focus()
    await page.keyboard.press('1')
    await page.keyboard.press('Enter')
    await expect(q('.slide-card strong')).toContainText('公視')
    await q('.round-tray [aria-label="預覽圖卡"]').click()
    await expect(q('.sp-preview canvas')).toHaveAccessibleName(/中央/)
    await expect(q('.sp-preview canvas')).not.toHaveAccessibleName(/聯合/)
    await q('.sp-sheet .pl-buttons button').last().click()
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      'https://lean.comeout.tw/#/play/scale/cna',
    )
    await q('.sp-friends summary').click()
    await expect(q('.friend-copy')).toContainText('複製立場卡 · 1 家')
    await escape()
    await expect(q('dialog[open]')).toHaveCount(0)
    await q('.slide-skip').click()
    const cumulative = q('.round-scope button').last()
    const editCna = async () => {
      await cumulative.click()
      await expect(q('.round-title')).toContainText('累計立場')
      await q('.round-edits summary').click()
      await q('.round-edits .pl-pick').filter({ hasText: '中央' }).click()
      await expect(q('.slide-card strong')).toContainText('中央')
    }
    await editCna()
    await q('.pl-dock .pl-main').click()
    await q('.sp-selection summary').click()
    await q('.sp-selection .pl-pick').filter({ hasText: '聯合' }).click()
    await q('.sp-done').click()
    await escape()
    await q('.pl-dock .pl-back').click()
    await expect(q('.round-poster canvas')).toBeVisible()
    await expect(q('.round-poster canvas')).not.toHaveAccessibleName(/聯合/)
    await checkInvite('scale', ['cna'])
    await editCna()
    await q('.slide-actions').getByRole('button', { name: /^(改為略過|略過並移出圖卡)$/ }).click()
    await expect(q('.round-title')).toContainText('已評 0 家，略過 2 家')
    await expect(q('.round-edits[open] .pl-pick')).toHaveCount(2)
    await q('.round-edits button[aria-label^="撤銷"]').click()
    await expect(q('.slide-card strong')).toContainText('中央')
    // The result has already been submitted before opening the management panel.
    answers = {}
    provider = 'google'
    ranked.push('storm', 'tvbs')
    await page.goto(origin + '/?complete#play')
    for (let i = 0; i < 10; i++) {
      await q('.slide-scale').focus()
      await page.keyboard.press('2')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(280)
    }
    await expect(q('.card-save')).toContainText('已儲存並計入公開統計')
    assert.deepEqual(answers, cards.get('google/api/cards/scale')!.answers)
    const roundSize = await q('.round-list button').count()
    assert.equal(Object.keys(answers).length, roundSize)
    await q('.round-tools [data-join] > summary').click()
    await q('.live-sent > details > summary').click()
    await expect(q('.tp-check li')).toHaveCount(5)
    await q('.live-more').click()
    await expect(q('.tp-check li')).toHaveCount(roundSize)
    await expect(q('.live-risk, .tp-agree, .live-submit')).toHaveCount(0)
    await q('.live-more').click()
    await expect(q('.tp-check li')).toHaveCount(5)
    const submittedWrites = privateWrites
    await q('.live-withdraw').click()
    await expect(q('.live-notice')).toContainText('已撤回')
    await expect(q('.card-save')).toHaveCount(0)
    assert.deepEqual({ ...answers }, {})
    await q('.dh-back').click()
    await expect(q('.dh-total strong')).toHaveText('0')
    await q('.dh-mine').click()
    await q('.dh-current').click()
    await expect(q('.round-poster canvas')).toBeVisible()
    await q('.round-tools [data-join] > summary').click()
    await expect(q('.live-submit')).toBeDisabled()
    assert.equal(privateWrites, submittedWrites)
    assert.deepEqual({ ...answers }, {})
    privateOnly = true
    await q('.round-share').click()
    await q('.sp-selection summary').click()
    await q('.sp-selection .pl-pick').first().click()
    await q('.sp-done').click()
    await expect(q('.card-save')).toContainText('僅自己可見')
    assert.equal(Object.keys(cards.get('google/api/cards/scale')!.answers).length, roundSize - 1)
    assert.deepEqual({ ...answers }, {})
    privateOnly = false
    await q('.dh-back').click()
    await expect(q('.dh-play')).toContainText('10/10')
    assert.ok(await q('.dh-play').evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight <= 54))
    await expect(q('.dh-grid .dh-done')).toHaveCount(10)
    if (mobile) {
      // The sticky preview must not cover the identity switch while typing.
      await page.setViewportSize({ width: 360, height: 640 })
      await page.goto(origin + '/?saved')
      await q('.dh-mine').click()
      await tierMode.click()
      await q('.live-saved .tl-custom summary').click()
      const identity = q('.live-saved [aria-label="圖卡署名"] button')
      await identity.last().click()
      await q('.live-saved input[aria-label="暱稱"]').fill('回訪者')
      await expect(q('.live-saved .round-poster canvas')).toHaveAccessibleName(/^回訪者/)
      await expect.poll(() => identity.first().evaluate((button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      })).toBe(true)
      await q('.live-saved .poster-zoom').tap()
      await expect(q('.sp-enlarged bdi')).toHaveText('回訪者')
      await expect(q('.sp-pan')).toHaveAttribute('data-zoom', 'false')
      await expect(q('.sp-pan canvas')).toBeInViewport({ ratio: 0.99 })
      await q('.sp-scale').tap()
      await expect(q('.sp-pan')).toHaveAttribute('data-zoom', 'true')
      await escape()
      await identity.first().click()
      await expect(q('.live-saved .round-poster canvas')).toHaveAccessibleName(/^匿名/)
      // Hold PNG encoding across a public refresh. Only an actual change to
      // the saved card or its signature should discard a pending share.
      answers = { udn: 1 }
      await page.goto(origin + '/?share')
      await page.evaluate(() => {
        const state = document.body.dataset
        Object.defineProperties(navigator, {
          canShare: { value: () => true },
          share: { value: async (data: ShareData) => {
            state.shared = data.files?.[0].type
          } },
        })
        const encode = HTMLCanvasElement.prototype.toBlob
        HTMLCanvasElement.prototype.toBlob = function (callback, ...options) {
          encode.call(this, (blob) => {
            window.addEventListener('finish-encoding', () => callback(blob), { once: true })
            state.encoding = 'pending'
          }, ...options)
        }
      })
      await q('.dh-mine').click()
      const share = q('.live-saved').getByRole('button', { name: '分享圖片' })
      await share.tap()
      await expect(q('body')).toHaveAttribute('data-encoding', 'pending')
      answers = { ...answers, setn: 2 }
      await change()
      await expect(q('.dh-total strong')).toHaveText('2')
      await page.evaluate(() => window.dispatchEvent(new Event('finish-encoding')))
      await expect(q('body')).toHaveAttribute('data-shared', 'image/png')
      await page.evaluate(() => {
        delete document.body.dataset.shared
        delete document.body.dataset.encoding
      })
      await share.tap()
      await expect(q('body')).toHaveAttribute('data-encoding', 'pending')
      await q('.live-saved .round-share').tap()
      await q('.live-saved .sp-identity button').last().tap()
      await q('.live-saved .sp-author input').fill('新署名')
      await expect(q('.live-saved .round-poster canvas')).toHaveAccessibleName(/^新署名/)
      await page.evaluate(() => window.dispatchEvent(new Event('finish-encoding')))
      assert.equal(await q('body').getAttribute('data-shared'), null)
      answers = {}
      await page.setViewportSize({ width, height: 568 })
    }
    for (const kind of ['scale', 'tier']) {
      provider = kind === 'scale' ? 'google' : 'password'
      const key = provider + '/api/cards/' + (kind === 'scale' ? 'scale' : 'tiers')
      const before: number = privateWrites
      await page.goto(origin + '/?private#/play/' + kind + '/udn')
      await q('.dh-play').click()
      await rateSet(kind === 'tier')
      await expect(q('.card-save')).toContainText(provider === 'google' ? '已儲存並計入公開統計' : '僅自己可見')
      assert.deepEqual(cards.get(key)?.answers, { udn: kind === 'scale' ? 0 : 1 })
      assert.equal(privateWrites, before + 1)
      await page.goto(origin + '/?restore')
      await q('.dh-mine').click()
      if (kind === 'tier') await tierMode.click()
      await q('.private-card button[aria-expanded]').click()
      await expect(q('.private-card canvas[role=img]')).toHaveAccessibleName(/聯合/)
      await focus()
      assert.equal(privateWrites, before + 1)
      await q('.private-card button[aria-label="刪除私人圖卡"]').click()
      await expect(q('.private-card')).toHaveCount(0)
      assert.ok(!cards.has(key))
      if (provider === 'google') assert.equal(answers.udn, 0)
    }
    provider = 'google'
    answers = {}
    // Opening management while a result saves must not offer a second submission.
    let release!: () => void
    holdSave = new Promise<void>((resolve) => { release = resolve })
    await page.goto(origin + '/?pending#/play/scale/udn')
    await q('.dh-play').click()
    await rateSet(false)
    await expect(q('.card-save')).toContainText('正在儲存')
    await q('.round-tools [data-join] > summary').click()
    await expect(q('.live-submission')).toContainText('讀取已提交的評分')
    await expect(q('.live-risk, .tp-agree, .live-submit')).toHaveCount(0)
    release()
    holdSave = undefined
    await expect(q('.card-save')).toContainText('已儲存並計入公開統計')
    await expect(q('.live-sent > details > summary')).toContainText('已提交 1 家')
    await expect(q('.live-risk, .tp-agree, .live-submit')).toHaveCount(0)
    answers = {}
    active = false
    await page.goto(origin + '/?paused#/play/scale/udn')
    await q('.dh-play').click()
    await rateSet(false)
    await expect(q('.card-save')).toContainText('已儲存 · 統計暫停收件')
    assert.deepEqual(answers, {})
    active = true
    rejectSave = true
    await page.goto(origin + '/?write-failure#/play/scale/udn')
    await q('.dh-play').click()
    await rateSet(false)
    await expect(q('.card-save')).toContainText('未能確認儲存')
    await expect(q('.round-export').getByRole('button', { name: '下載圖片' })).toBeEnabled()
    rejectSave = false
    provider = null
    const guestWrites = privateWrites
    await page.goto(origin + '/?guest#/play/scale/udn')
    await q('.dh-play').click()
    await rateSet(false)
    provider = 'google'
    await focus()
    await q('.round-tools [data-join] > summary').click()
    await expect(q('.live-risk')).toBeVisible()
    assert.equal(privateWrites, guestWrites)
    // Returning to a guest result after signing in is not a new generation.
    for (const kind of ['scale', 'tier']) {
      provider = null
      await page.goto(origin + '/?guest-return-' + kind + '#/play/' + kind + '/udn')
      await q('.dh-play').click()
      await rateSet(kind === 'tier')
      if (kind === 'tier') {
        await page.evaluate(() => { location.hash = '#/play/tier/cna' })
        await expect(q('.dh-deck button')).toHaveAccessibleName(/中央/)
        await q('.dh-play').click()
        await rateSet(true)
        await q('.tl-scope button').last().click()
        await expect(q('.round-poster canvas')).toHaveAccessibleName(/聯合/)
      }
      await expect(q('.round-title')).toContainText('重整會清除草稿')
      await page.getByRole('button', { name: '回首頁看統計' }).click()
      provider = 'google'
      await focus()
      await q('.dh-mine').click()
      await expect(q('.reader-profile')).toBeVisible()
      await q('.dh-current').click()
      await expect(q('.round-poster canvas')).toBeVisible()
      await q('.round-tools [data-join] > summary').click()
      await expect(q('.live-identity')).toBeVisible()
      assert.equal(privateWrites, guestWrites)
      if (kind === 'tier') await expect(q('.round-title')).toContainText('累計評價')
    }
    // The recap mounts behind the comparison when the last missing answer is filled.
    await page.goto(origin + '/?hidden#/play/scale/udn')
    await q('.dh-play').click()
    await q('.pl-compare').click()
    await q('#sp-pasted').fill('Lean · 我眼中的媒體 · 五段量尺 · 1 家\n聯合新聞網　明顯偏綠')
    await q('.friend-first .rp-answer button').first().click()
    await expect(q('.round-poster canvas')).toBeVisible()
    await expect(q('dialog[open] .friend-result')).toBeVisible()
    await expect(q('.card-save')).toHaveCount(0)
    assert.equal(privateWrites, guestWrites)
    await escape()
    await expect(q('.card-save')).toContainText('已儲存並計入公開統計')
    assert.equal(privateWrites, guestWrites + 1)
    assert.deepEqual({ ...answers }, { udn: 0 })
    answers = {}
    provider = null
    ranked = []
    await page.goto(origin + '/?no-ranking#tier')
    await expect(q('.dh-launch')).toContainText('暫無精選名單')
    await expect(q('.dh-play')).toHaveCount(0)
    await q('.dh-pick').click()
    await expect(q('.dh-picklist button')).toHaveCount(rows.length)
    await q('.dh-picklist button').first().click()
    await q('.dh-picker .pl-main').click()
    await expect(q('.tl-current')).toBeVisible()
    await page.goto(origin + '/?no-ranking#/play/scale/yahoo,mirror')
    await q('.dh-play').click()
    await expect(q('.slide-card strong')).toContainText('Yahoo')
    offline = true
    await page.goto(origin + '/?offline')
    await expect(q('.dh-offline a[href*="withdraw"]')).toBeVisible()
    await expect(q('.dh-offline .live-login')).toBeVisible()
    provider = 'google'
    await focus()
    await expect(scaleMode).toBeVisible()
    await expect(tierMode).toBeVisible()
    await expect(q('.reader-empty')).toBeVisible()
    await expect(q('.reader-empty button')).toHaveCount(0)
    await tierMode.click()
    await expect(q('.live-withdraw')).toBeVisible()
    assert.deepEqual(changes, ['POST', 'DELETE', 'DELETE'])
    assert.deepEqual(errors, [])
    console.log(width, '首頁、兩種統計、直接作答、已存圖卡、返回與斷線撤回入口通過')
    if (mobile) console.log(width, '完整分級圖、統計刷新不中斷分享、換署名取消舊圖分享通過')
    await page.close()
  }
} finally {
  await browser.close()
}
