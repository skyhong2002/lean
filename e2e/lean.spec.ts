import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const button = (page: Page, name: RegExp | string) => page.getByRole('button', { name, exact: typeof name === 'string' })
const pick = async (page: Page, name: RegExp | string) => button(page, name).click()
async function startBallot(page: Page) {
  await pick(page, '開始標註')
  await expect(page.getByRole('heading', { name: '中央社', exact: true })).toBeVisible()
}

async function openBallot(page: Page, url = '/') {
  await page.goto(url)
  await startBallot(page)
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
}
async function a11y(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map(v => [v.id, v.nodes.map(n => [n.target,n.failureSummary])])).toEqual([])
}

test('home supports keyboard entry and stays accessible across viewport sizes', async ({ page }) => {
  await page.goto('/')
  const start = button(page, '開始標註')
  await expect(start).toBeVisible()
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '媒體清單' })).toHaveCount(0)
  await a11y(page)
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 700 })
    await fits(page)
  }
  await a11y(page)
  await start.focus()
  await expect(start).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '中央社', exact: true })).toBeVisible()
})

test.describe('mobile homepage without an account service', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  for (const status of [404, 200]) {
    test(`/api/me returning ${status} HTML still allows guest use`, async ({ page }) => {
      await page.route('**/api/me', route => route.fulfill({
        status,
        contentType: 'text/html',
        body: '<!doctype html><title>Static host</title>',
      }))
      const response = page.waitForResponse('**/api/me')
      await page.goto('/')
      expect((await response).status()).toBe(status)
      const start = button(page, '開始標註')
      await expect(start).toBeEnabled()
      await expect(button(page, '登入或註冊')).toHaveCount(0)
      await fits(page)
      await start.tap()
      await button(page, /^偏藍/).tap()
      await expect(button(page, /^偏藍/)).toHaveAttribute('aria-pressed', 'true')
      await fits(page)
    })
  }

  test('320px directory opens the selected medium and refresh drops the draft', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/')
    const directory = page.getByRole('region', { name: '從熟悉的媒體開始' })
    await expect(directory.getByRole('button')).toHaveCount(8)
    await directory.getByRole('button', { name: /公視新聞/ }).tap()
    await expect(page.getByRole('heading', { name: '公視新聞', exact: true })).toBeVisible()
    await button(page, /^接觸不足/).tap()
    await fits(page)
    await page.reload()
    await expect(button(page, '開始標註')).toBeVisible()
    await expect(directory.getByRole('button', { name: /已回答|已略過/ })).toHaveCount(0)
    await fits(page)
  })
})

test('keyboard, exclusive answers, corrections, reset and session privacy', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => { if (request.url().startsWith('http')) requests.push(request.url()) })
  await openBallot(page)
  const blue = button(page, /^偏藍/)
  await blue.focus()
  await page.keyboard.press('Space')
  await expect(blue).toHaveAttribute('aria-pressed', 'true')
  await pick(page, /^偏綠/)
  await pick(page, /^依議題而異/)
  await expect(blue).toHaveAttribute('aria-pressed', 'false')
  await pick(page, /^偏白/)
  await pick(page, /^偏紅/)
  await pick(page, '下一家')
  await expect(page.getByRole('heading', {name:'公視新聞'})).toBeFocused()
  await pick(page, /^接觸不足/)
  await pick(page, /^總覽/)
  await expect(page.locator('.result-counts')).toContainText('已答 2 / 8 家')
  await expect(button(page, '修改中央社')).toHaveCount(2)
  await button(page, '中央社移回未分類').first().click()
  await expect(button(page, '修改中央社')).toHaveCount(0)
  await expect(button(page, '標註中央社')).toBeFocused()
  await pick(page,'修改公視新聞')
  await pick(page,/^有接觸但難判斷/)
  await pick(page,/^總覽/)
  await expect(page.getByRole('heading',{name:'有接觸但難判斷'})).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await pick(page,'全部清除')
  await expect(blue).toHaveAttribute('aria-pressed','false')
  await pick(page, /^偏藍/)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0,0,''])
  await page.reload()
  await startBallot(page)
  await expect(blue).toHaveAttribute('aria-pressed','false')
  expect(requests.filter(url => !url.startsWith('http://127.0.0.1:4173/'))).toEqual([])
})

test('all skipped completes without a political card', async ({ page }) => {
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await openBallot(page)
  for (let i = 0; i < 8; i++) {
    await pick(page, '略過這家')
    await pick(page, i < 7 ? '下一家' : /完成.*總覽/)
  }
  await expect(page.locator('.result-counts')).toContainText('已答 0 / 8 家')
  await expect(button(page,'製作分享圖卡')).toHaveCount(0)
  await pick(page,'試用研究')
  await pick(page,'試用紀錄')
  await expect(page.getByText('全部略過').locator('..')).toContainText('是')
})

test('share only explicitly selected answers, download a real PNG, and start fresh from the link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write','clipboard-read'])
  await openBallot(page, '/?private=hidden#secret')
  await pick(page, /^偏藍/)
  await pick(page, '下一家')
  await pick(page, /^偏綠/)
  await pick(page, /^總覽/)
  await pick(page,'製作分享圖卡')
  await expect(button(page,'下載圖卡')).toBeDisabled()
  await page.getByRole('checkbox',{ name:/中央社/ }).check()
  const preview = page.locator('canvas')
  await expect(preview).toHaveAttribute('aria-label', /中央社/)
  await expect(preview).not.toHaveAttribute('aria-label', /公視新聞/)
  const download = page.waitForEvent('download')
  await pick(page,'下載圖卡')
  const downloaded = await download
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile(await downloaded.path())
  expect(bytes.subarray(1,4).toString()).toEqual('PNG')
  expect(bytes.readUInt32BE(16)).toBe(1080)
  const contents = await preview.evaluate((e: HTMLCanvasElement)=>e.toDataURL().split(',')[1])
  expect(bytes.equals(Buffer.from(contents,'base64'))).toBeTruthy()
  await pick(page,'複製文字')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('中央社')
  expect(text).not.toMatch(/公視|偏綠/)
  await pick(page,'複製活動連結')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url).toBe('http://127.0.0.1:4173/')
  const recipient = await context.newPage()
  await openBallot(recipient, url)
  await expect(recipient.locator('main [aria-pressed="true"]')).toHaveCount(0)
  await pick(page,'全部選取')
  await expect(preview).toHaveAttribute('aria-label', /公視新聞/)
  await pick(page,'全部取消')
  await expect(preview).toBeHidden()
  await expect(button(page,'複製文字')).toBeDisabled()
})

test('native cancellation keeps draft and clipboard denial offers manual copying', async ({ page }) => {
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'share',{value:async () => {throw new DOMException('cancel','AbortError')}})
    Object.defineProperty(navigator,'clipboard',{value:undefined})
  })
  await openBallot(page)
  await pick(page,/^偏紅/)
  await pick(page,/^總覽/)
  await pick(page,'製作分享圖卡')
  await pick(page,'全部選取')
  await pick(page,'系統分享')
  await expect(page.getByRole('status')).toContainText('已取消分享')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await pick(page,'複製文字')
  await expect(page.getByLabel('手動複製內容')).toHaveValue(/中央社/)
  await pick(page,'試用研究')
  await pick(page,'試用紀錄')
  await expect(page.getByText('取消系統分享',{exact:true}).locator('..')).toContainText('1 次')
  await expect(page.getByText('系統接手分享',{exact:true}).locator('..')).toContainText('0 次')
})

test('comparison, wording and reset on a narrow screen', async ({ page }) => {
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await page.setViewportSize({width:320,height:640})
  await openBallot(page)
  await pick(page,'試用研究')
  await fits(page)
  for (let i=1; i<=5; i++) {
    await pick(page,new RegExp('開始第 '+i+' 回合'))
    await fits(page)
    if (i !== 3) {
      for (const group of await page.locator('.st-example [role="group"]').all()) {
        await group.getByRole('button',{name:'略過'}).click()
      }
    }
    if (i===3 || i===5) {
      for (let j=0;j<4;j++) await pick(page,/^會推薦/)
    }
    await pick(page,'完成本回合')
    await pick(page,'願意')
    await pick(page,i===5 ? '查看比較':'下一回合')
  }
  await expect(page.locator('.st-results > div')).toHaveCount(5)
  await fits(page)
  await pick(page,'詞義試讀')
  await pick(page,'偶爾看')
  for(let i=0;i<10;i++) {
    await pick(page,i<5?'中立':'多方並陳')
    await pick(page,i===4?'進入第二輪':i===9?'對照兩輪結果':'下一個情境')
  }
  await expect(page.locator('article.st-reading')).toHaveCount(5)
  await page.getByLabel('你怎麼理解「偏紅」？').fill('示例理解')
  await pick(page,'與試用題文對照')
  await expect(page.getByText(/你的理解.*示例理解/)).toBeVisible()
  await expect(page.getByRole('group',{name:/指涉是否一致/})).toHaveCount(4)
  await fits(page)
  await pick(page,'試用紀錄')
  await fits(page)
  await page.getByText('給收件者試讀的虛構圖卡').click()
  await pick(page, '單獨展示圖卡')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveAccessibleName(/虛構試刊 A/)
  await page.keyboard.press('Escape')
  await pick(page,'清除研究並換組')
  await pick(page,'確認清除')
  await expect(page.locator('.st-reading, .st-results')).toHaveCount(0)
})

test('layout and accessible controls across major screens', async ({page})=>{
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await openBallot(page)
  await a11y(page)
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:800})
    await fits(page)
  }
  await page.setViewportSize({ width: 360,height: 760 })
  await pick(page,/^偏白/)
  await pick(page,/^總覽/)
  await fits(page)
  await a11y(page)
  await pick(page,'製作分享圖卡')
  await pick(page,'全部選取')
  await fits(page)
  await a11y(page)
  await pick(page,'試用研究')
  await a11y(page)
})

test('dark mode, small displays, plain-text fallback and clear selection', async ({page}) => {
  await page.setViewportSize({width:320,height:640})
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await openBallot(page)
  await pick(page,/切換淺色/)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await pick(page, '下一家')
  await expect(page.getByRole('status')).toContainText('請先選')
  for (const option of [/^偏藍/, /^偏綠/, /^偏白/, /^偏紅/]) await pick(page,option)
  await fits(page)
  await pick(page,/^總覽/)
  await fits(page)
  await pick(page, '製作分享圖卡')
  await pick(page,'全部選取')
  await expect(page.getByText('裝置無法產圖', {exact:false})).toBeVisible()
  await expect(page.locator('pre')).toContainText('偏藍、偏綠、偏白、偏紅')
  await expect(button(page,'下載圖卡')).toBeDisabled()
  await pick(page,'全部取消')
  await expect(page.locator('pre')).toHaveCount(0)
  await fits(page)
})

test('dark mode contrast on ballot, results, sharing and research', async ({page})=>{
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/')
  await expect(button(page, '開始標註')).toBeVisible()
  await a11y(page)
  await startBallot(page)
  await pick(page,/^偏白/)
  await a11y(page)
  await pick(page,/^總覽/)
  await a11y(page)
  await pick(page,'製作分享圖卡')
  await pick(page,'全部選取')
  await a11y(page)
  await pick(page,'試用研究')
  await a11y(page)
  await pick(page,'試用紀錄')
  await a11y(page)
})

test('late share and clipboard callbacks cannot change a new trial', async ({page}) => {
  await page.route('http://127.0.0.1:4173/', route => route.fulfill({path:'private/research/index.html'}))
  await page.addInitScript(() => {
    const pending = () => new Promise<void>(resolve => {
      window.addEventListener('finishOldTrial', () => resolve(), {once:true})
    })
    Object.defineProperty(navigator,'share',{value:pending})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:pending}})
  })
  await openBallot(page)
  await pick(page,/^偏白/)
  await pick(page,/^總覽/)
  await pick(page,'製作分享圖卡')
  await pick(page,'全部選取')
  await pick(page,'複製文字')
  await pick(page,'系統分享')
  await pick(page,'返回總覽')
  page.once('dialog', dialog=>dialog.accept())
  await pick(page,'全部清除')
  await page.evaluate(()=>window.dispatchEvent(new Event('finishOldTrial')))
  await pick(page,'試用研究')
  await pick(page,'試用紀錄')
  for (const key of ['已複製結果文字','呼叫系統分享','系統接手分享']) {
    await expect(page.getByText(key,{exact:true}).locator('..')).toContainText('0 次')
  }
})

test('forced colors and keyboard focus remain usable in short viewports', async ({page})=>{
  await page.emulateMedia({forcedColors:'active'})
  await page.setViewportSize({width:800,height:500})
  await openBallot(page)
  const stations = page.getByRole('navigation',{name:'媒體清單'}).getByRole('button')
  await stations.first().focus()
  for(let i=1; i<8; i++) await page.keyboard.press('Tab')
  await expect(stations.last()).toBeFocused()
  await expect(stations.last()).toBeInViewport()
  await page.setViewportSize({width:320,height:640})
  await pick(page,/^接觸不足/)
  await expect(page.locator('.ballot-option-mark svg:visible')).toHaveCount(1)
  await pick(page,'清除這家')
  await expect(page.locator('h1')).toBeFocused()
  await expect(page.locator('h1')).toBeInViewport()
  await expect(page.locator('.ballot-option-mark svg:visible')).toHaveCount(0)
})

test('offline HTML works without sending requests or exposing a file path', async ({page})=>{
  const {pathToFileURL} = await import('node:url')
  const external: string[] = []
  page.on('request', request => { if (!request.url().startsWith('file:')) external.push(request.url()) })
  await openBallot(page, pathToFileURL('dist/index.html').href)
  await pick(page,/^偏白/)
  await pick(page,/^總覽/)
  await pick(page,'製作分享圖卡')
  await pick(page,'全部選取')
  await expect(button(page,'下載圖卡')).toBeEnabled()
  await expect(button(page,'複製活動連結')).toHaveCount(0)
  expect(external).toEqual([])
})

test('default build has eight distinct text marks and no private logos', async ({page}) => {
  const { readFile } = await import('node:fs/promises')
  expect(await readFile('dist/index.html', 'utf8')).not.toContain('data:image/png;base64,')
  await page.setViewportSize({ width: 320, height: 640 })
  await openBallot(page)
  const marks = page.locator('.ballot-list .media-mark')
  await expect(marks).toHaveCount(8)
  const labels = await marks.evaluateAll(nodes => nodes.map(n => getComputedStyle(n, '::before').content))
  expect(new Set(labels).size).toBe(8)
  await expect(page.locator('h1')).toHaveAccessibleName('中央社')
  await marks.last().click()
  await expect(page.locator('h1')).toHaveAccessibleName('TVBS 新聞')
  await fits(page)
})

test('production footer and chapter links preserve an in-progress answer', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('body')).not.toContainText(/虛構試刊|試用研究|Lean／媒體觀察/)
  await page.getByRole('link',{name:'資料與計算說明'}).click()
  await expect(page.locator('.footer-notes')).toHaveAttribute('open','')
  await page.locator('#method a').click()
  await expect(page).toHaveURL(/\/method\/#about$/)
  await page.getByRole('button',{name:'回首頁'}).click()
  await startBallot(page)
  await pick(page,/^接觸不足/)
  await page.getByRole('link',{name:'說明',exact:true}).click()
  await expect(page.getByRole('navigation',{name:'本頁大綱'})).toBeVisible()
  await page.locator('.guide-page nav a[href="#privacy"]').click()
  await expect(page).toHaveURL(/\/method\/#privacy$/)
  await pick(page,'返回原頁')
  await expect(button(page,/^接觸不足/)).toHaveAttribute('aria-pressed','true')
  await page.locator('.footer-notes summary').click()
  await expect(page.locator('#method')).toContainText('觀察期間與標註方式')
  await pick(page,'回到頂端')
  await expect(page.locator('.site-brand')).toBeFocused()
})

test('guide works on direct entry, mobile and dark mode', async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/method/#media')
  await expect(page.locator('.guide-media li')).toHaveCount(8)
  await expect(page.locator('#media')).toBeInViewport()
  await a11y(page)
  for (const width of [1440,900,480,390,320]) {
    await page.setViewportSize({width,height:730})
    await fits(page)
  }
  await a11y(page)
  await pick(page,'安裝 Web App')
  await expect(page.getByRole('dialog')).toBeVisible()
  await pick(page,'知道了')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('no static substitutions when the live source is unavailable', async ({page}) => {
  await page.route('https://lean.comeout.tw/**', route => {
    if (route.request().resourceType() === 'document') return route.fulfill({path:'dist/index.html'})
    return route.abort()
  })
  await page.goto('https://lean.comeout.tw/')
  await expect(page.locator('.directory-status')).toContainText('暫時無法取得')
  await expect(button(page,'開始標註')).toBeDisabled()
  await expect(page.locator('.home-stations li, .source-stats strong')).toHaveCount(0)
  await pick(page,'重新讀取')
  await expect(page.locator('.directory-status')).toContainText('暫時無法取得')
  await page.locator('.site-help a').click()
  await expect(page.locator('.guide-media li')).toHaveCount(0)
})
