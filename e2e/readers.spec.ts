import { expect, test } from '@playwright/test'

test('public reader feed reconnects after a capacity or rate limit response', async ({ page }) => {
  await page.clock.install()
  await page.route('**/live', route => route.fulfill({ path: 'private/live/index.html', contentType: 'text/html' }))
  const responses = [503, 429, 200]
  await page.route('**/api/readers', async route => {
    const status = responses.shift() ?? 503
    await route.fulfill({ status, contentType: 'text/event-stream', body: status === 200 ? 'data: []\n\n' : '' })
  })
  await page.goto('/live')
  await expect(page.getByText(/正在重新連線/)).toBeVisible()
  await page.clock.fastForward(6000)
  await expect.poll(() => responses.length).toBe(1)
  await page.clock.fastForward(6000)
  await expect.poll(() => responses.length).toBe(0)
})

test('live comparisons, new invitations and evidence use the same ranked publishers', async ({ page }) => {
  const {directory} = await import('../server/media')
  const {ALL_MEDIA} = await import('../src/catalog')
  const stamp = new Date().toISOString()
  const media = ALL_MEDIA.map(({id,name,url})=>({media:id,title:name,icon:'',last24h:1,sourceKind:'publisher',
    tagDomains:[new URL(url).hostname.replace(/^www\./,'')]}))
  const sites = ['tw.news.yahoo.com','setn.com','udn.com'].map((domain,i)=>({
    rank:i+1,domain,name:domain,taiwanVisits:10-i,taiwanBasis:'measured',
  }))
  const data = directory({generatedAt:stamp,totals:{last24h:3,publishingMedia24h:3},media},Date.now(),
    {month:'202611',fetchedAt:stamp,sites})
  await page.route('**/live',r=>r.fulfill({path:'private/live/index.html',contentType:'text/html'}))
  await page.route('**/api/readers',r=>r.fulfill({contentType:'text/event-stream',body:'data: []\n\n'}))
  await page.route('**/api/media',r=>r.fulfill({json:{...data,validFor:240000}}))
  await page.goto('/live')
  const rows = page.locator('.compare ~ .rows button')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Yahoo')
  await page.getByRole('link',{name:'來源對照'}).click()
  await expect(page.locator('.source-table tbody tr')).toHaveCount(3)
  await page.locator('.source-action button').nth(1).click()
  await expect(page.locator('.question h2')).toContainText('三立')
  await expect(page.locator('.solo:visible .source-links a')).toHaveCount(5)
  await page.getByRole('button',{name:'只留在本頁'}).click()
  await page.getByRole('link',{name:'朋友對照'}).click()
  await page.getByRole('button',{name:'換名單'}).click()
  await expect(page.locator('.sheet .rows button')).toHaveCount(3)
  await page.goto('/live#/contribute/udn,setn,yahoo')
  await expect(page.locator('.board button.columns').first()).toContainText('Yahoo')
  await page.goto('/live#/contribute/udn,musou')
  await expect(page.getByText(/部分媒體目前不在名單中/)).toBeVisible()
  await page.getByRole('button',{name:'找回對照'}).click()
  await expect(page.getByLabel('我傳出的訊息')).toBeVisible()
  await expect(page.getByRole('button',{name:'換我選'})).toHaveCount(0)
  await page.route('**/api/media',r=>r.fulfill({status:503}))
  await page.goto('/live#readers')
  await page.reload()
  await expect(page.getByText(/暫時讀不到/)).toBeVisible()
  await expect(rows).toHaveCount(0)
  await expect(page.getByText('撤回先前的觀察')).toBeVisible()
})
