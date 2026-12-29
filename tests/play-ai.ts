import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import type { Bundle } from '../src/play/feeds.ts'
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
try {
  for (const width of [320, 390, 728]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 320 ? 590 : 800 },
      isMobile: true,
      hasTouch: true,
      locale: 'zh-TW',
      colorScheme: width === 390 ? 'dark' : 'light',
    })
    p.setDefaultTimeout(3500)
    const failures: string[] = []
    p.on('pageerror', (e) => failures.push(e.message))
    p.on('request', (r) => {
      if (r.url().startsWith('http')) failures.push('unexpected request')
    })
    await p.route(/^https?:/, (r) => r.abort())
    await p.goto(pathToFileURL('private/play/index.html').href)
    const el = (s: string) => p.locator(s)
    const checkQuote = async (original: string) => {
      const quote = el('.air-quote blockquote span')
      await quote.waitFor()
      const text = await quote.textContent()
      assert.ok(text && original.startsWith(text))
      assert.doesNotMatch(text, /[，、：；,:;\s]$/u)
      assert.match(original.slice(text.length), /^[，、：；,:;\s]*$/u)
    }
    const click = async (name: string) => p.getByRole('button', { name, exact: true }).tap()
    const openTopics = async () => {
      await el('.pl-top .pl-icon').tap()
      await el('.pl-ai').tap()
    }
    const topics = el('.pl-challenge')
    const back = p.getByRole('button', { name: '回主題清單', exact: true })
    const { rounds, rows }: Bundle = JSON.parse((await el('#play-data').textContent()) ?? '{}')
    assert.ok(rounds?.length)
    await el('.slide-scale button').first().tap()
    const card = await el('.slide-card strong').innerText()
    const answer = await el('.pl-last').innerText()
    await openTopics()
    await topics.last().tap()
    await el('.air-panel h2:focus').waitFor()
    if (rounds.length > 1) {
      assert.ok(
        await back.evaluate((button) => {
          const rect = button.getBoundingClientRect()
          return rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth
        }),
      )
      await back.tap()
      await topics.last().and(el(':focus')).waitFor()
      await topics.first().tap()
      await p.evaluate(() => history.back())
      await topics.first().and(el(':focus')).waitFor()
      await topics.last().tap()
      await el('.air-choices button').first().tap()
      await p.keyboard.press('Escape')
      await topics.last().and(el(':focus')).waitFor()
    } else assert.equal(await back.count(), 0)
    await p.keyboard.press('Escape')
    await el('.pl-top .pl-icon:focus').waitFor()
    assert.equal(await el('dialog').count(), 0)
    assert.equal(await el('.slide-card strong').innerText(), card)
    assert.equal(await el('.pl-last').innerText(), answer)
    for (const [i, round] of rounds.entries()) {
      await openTopics()
      await topics.nth(i).tap()
      assert.equal((await el('.air-badge').innerText()).trim(), 'AI 草稿 · 待人工覆核')
      assert.equal(await el('.air-choices button').count(), 3)
      await checkQuote(round.questions[0].quote)
      assert.equal(await el('.air-comparison').count(), 0)
      if (!i) {
        await el('.air-choices button').first().tap()
        await click('看解釋')
      } else await click('略過看解釋')
      assert.ok((await el('.air-explain').last().innerText()).includes('草稿參考答案'))
      const answer = el('.air-explain:focus')
      await answer.waitFor()
      const area = (await answer.boundingBox())!
      const top = (await el('.pl-head').boundingBox())!
      const bottom = (await el('.air-actions').boundingBox())!
      assert.ok(area.y < bottom.y && area.y + area.height > top.y + top.height)
      if (area.height + top.height <= bottom.y - top.y) {
        assert.ok(area.y >= top.y + top.height && area.y + area.height <= bottom.y)
      }
      await click('下一題')
      assert.equal(await el('.air-choices button').count(), 3)
      await checkQuote(round.questions[1].quote)
      if (!i) {
        await el('.air-choices button').last().tap()
        await click('完成加題')
      } else await el('.air-actions .pl-link').tap()
      await checkQuote(round.questions[1].quote)
      await click('逐家對照 AI 判讀')
      assert.match(await el('.air-panel').innerText(), /AI 生成草稿/)
      assert.doesNotMatch(await el('.air-panel').innerText(),/lean-body-|gpt-|sky-quality/)
      for (const [j, source] of round.sources.entries()) {
        await el('.air-publishers').first().locator('button').nth(j).tap()
        assert.equal(await el('.air-note a').getAttribute('href'), source.url)
        assert.equal(await el('.air-note p').textContent(), source.excerpt)
        assert.ok((await el('.air-note').innerText()).includes(source.chars + ' 字'))
        assert.deepEqual(await el('.air-comparison b').allTextContents(), [source.headlineTone, source.tone])
        if (source.reading.status === 'proposed') await checkQuote(source.reading.quote)
        else assert.equal(await el('.air-quote').count(), 0)
        assert.ok(
          await p.evaluate(
            () =>
              document.querySelector('dialog')!.scrollWidth <= document.querySelector('dialog')!.clientWidth &&
              document.documentElement.scrollWidth <= innerWidth,
          ),
        )
      }
      await el('.air-actions .pl-main').tap()
      assert.equal(
        await el('.slide-card strong').innerText(),
        rows.find((m) => m.id === round.sources.at(-1)?.medium)?.name,
      )
      assert.match((await el('.pl-progress').getAttribute('aria-label')) ?? '', /已填 1 家/)
    }
    await openTopics()
    await topics.first().tap()
    assert.equal(await el('.air-choices button[aria-pressed=true]').count(), 0)
    await click('關閉')
    const [last, previous] = rounds.map((r) => r.expiresAt).sort((a, b) => b - a)
    if (previous < last) {
      await p.clock.setFixedTime(new Date(previous))
      await p.reload()
      await openTopics()
      assert.equal(await topics.count(), 1)
      await topics.first().tap()
      assert.equal(await back.count(), 0)
      await p.keyboard.press('Escape')
      await el('.pl-top .pl-icon:focus').waitFor()
    }
    assert.deepEqual(failures, [])
    console.log(width, '本機題組通過')
    await p.close()
  }
} finally {
  await browser.close()
}
