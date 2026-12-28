import { expect, test } from '@playwright/test'
import { directory } from '../server/media'
import { newsFeed } from '../server/news'

test('品牌改名後仍能依顯示名稱找報導，來源時間和過期事件分開處理', async ({ page }) => {
  expect(new URL(test.info().project.use.baseURL!).hostname).toBe('127.0.0.1')
  const now = Date.parse('2026-12-01T04:00:00Z')
  const newName = '測試新社名'
  const media = directory({
    generatedAt: '2026-12-01T03:59:00Z', totals: { last24h: 30, publishingMedia24h: 2 },
    media: [{ media: 'cna', title: newName, icon: '', last24h: 1 }],
  }, now)
  const article = {
    id: 1, media: 'cna', mediaTitle: '測試舊社名', title: '測試交通報導',
    publishedAt: '2026-12-01T03:30:00Z', url: 'https://example.org/report',
  }
  const feed = newsFeed({ generatedAt: '2026-12-01T03:59:50Z', articles: [article] }, {
    generatedAt: '2026-12-01T03:55:00Z', eventHour: '2026-12-01T03:00:00Z',
    events: [{ major: ['過期事件'], href: '/eve/1/', articles: [article] }],
  }, now)
  await page.route('**/api/me', route => route.fulfill({ json: { user: null, google: false, media: true } }))
  await page.route('**/api/media', route => route.fulfill({ json: { ...media, validFor: 240000 } }))
  await page.route('**/api/news', route => route.fulfill({ json: feed }))
  await page.goto('/#/insights')
  const sources = page.locator('.origins')
  await sources.locator('summary').click()
  await expect(sources.getByRole('link', { name: newName })).toHaveAttribute('href', 'https://www.cna.com.tw/')
  await expect(sources.locator('li')).toContainText('別名含 中央社')
  await expect(sources.locator('time').first()).toHaveAttribute('datetime', media.generatedAt)
  await expect(sources.locator('time').last()).toHaveAttribute('datetime', media.fetchedAt)
  await expect(sources).toContainText('公開查詢不代表取得文章或圖示的重製授權')
  await page.getByRole('button', { name: '新聞與議題' }).click()
  await expect(page.getByText('暫時無法取得同題報導。')).toBeVisible()
  await expect(page.locator('.news-story strong')).toHaveText(newName)
  await expect(page.locator('.news-story time')).toHaveAttribute('datetime', article.publishedAt)
  await expect(page.locator('.news-source time')).toHaveAttribute('datetime', feed.generatedAt)
  for (const query of [article.mediaTitle, newName]) {
    await page.getByLabel('搜尋標題或媒體').fill(query)
    await expect(page.getByRole('link', { name: /測試交通報導/ })).toHaveAttribute('href', article.url)
  }
})

test('news ranks govern the dashboard, contributions and grouped source links',async({page})=>{
  const {rankedChannels} = await import('../src/insights/rankedChannels')
  const {ALL_MEDIA} = await import('../src/catalog')
  const generatedAt = new Date().toISOString()
  const sites = ['tw.news.yahoo.com','setn.com','udn.com'].map((domain,i)=>({
    rank:i+1,domain,name:domain,taiwanVisits:15-i,taiwanBasis:'measured',
  }))
  const media = ALL_MEDIA.map(({id,name,url},i)=>({media:id,title:name,icon:'',last24h:i,sourceKind:'publisher',
    tagDomains:[new URL(url).hostname.replace(/^www\./,'')]}))
  const data = directory({generatedAt,totals:{last24h:500,publishingMedia24h:48},media},Date.now(),
    {month:'202611',fetchedAt:generatedAt,sites})
  await page.route('**/api/me',route=>route.fulfill({json:{user:null,google:false,media:true}}))
  await page.route('**/api/media',route=>route.fulfill({json:{...data,validFor:240000}}))
  await page.goto('/')
  await expect(page.locator('.home-result-row')).toHaveCount(3)
  await expect(page.locator('.home-result-row').first()).toContainText('Yahoo新聞')
  await expect(page.locator('.home-result-row').nth(1)).toContainText('三立新聞網')
  await page.getByRole('button',{name:/文章與頻道對照/}).click()
  const table = page.locator('.source-table')
  await expect(table.locator('tbody tr')).toHaveCount(3)
  await expect(table.getByRole('link',{name:'Yahoo風向'})).toHaveAttribute('href','https://youtube.observe.tw/channels/269')
  await page.getByLabel('搜尋媒體、網域或頻道').fill('SETN')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(table.locator('.source-channels a')).toHaveCount(rankedChannels['setn.com'].length)
  await page.getByRole('tab',{name:'頻道與影片'}).click()
  await page.getByRole('combobox',{name:'頻道',exact:true}).selectOption('185')
  await expect(page.getByRole('link',{name:/查看期間影片/})).toHaveAttribute('href',/channelId=185&from=/)
  await page.getByRole('button',{name:'貢獻',exact:true}).click()
  await expect(page.locator('.home-stations li').first()).toContainText('Yahoo新聞')
  await page.locator('.home-stations li').nth(1).locator('summary').click()
  await expect(page.locator('.home-stations li').nth(1).locator('a').first()).toHaveAttribute('href','https://tag.observe.tw/media/setn/')
  await page.getByRole('button',{name:'逐家標註'}).click()
  await expect(page.locator('#ballot-media')).toContainText('Yahoo新聞')
})

test('unavailable live roster never populates the homepage from historical reports',async({page})=>{
  const {observationPeriod}=await import('../src/model')
  const period=observationPeriod(new Date(Date.now()-86400000))
  await page.route('**/api/me',r=>r.fulfill({json:{user:null,google:false,media:true}}))
  await page.route('**/api/media',r=>r.fulfill({status:503}))
  await page.route('**/api/community?*',r=>r.fulfill({json:{
    active:true,paused:false,windows:[{period,version:'media-v1',updatedAt:new Date().toISOString()}],
    reports:[{id:'musou',total:20,sample:null,counts:{blue:10,green:10,red:0,white:0,varies:0,unclear:0,unfamiliar:0,unsure:0,skip:0}}],
  }}))
  await page.goto('/')
  await expect(page.locator('.home-results .dash-top')).toContainText(period)
  await expect(page.locator('.directory-status')).toContainText('暫時無法取得')
  await expect(page.locator('.home-result-row')).toHaveCount(0)
  await expect(page.locator('.dash-stats strong').last()).toHaveText('—')
  await page.getByRole('button',{name:'群體分布',exact:true}).click()
  await expect(page.getByRole('region',{name:'第一家分布'})).toContainText('回覆 20 份')
})

test('the offline directory retains the date-filtered video lookup',async({page})=>{
  await page.goto('/#/insights')
  await page.getByRole('tab',{name:'頻道與影片'}).click()
  const select=page.getByRole('combobox',{name:'頻道',exact:true})
  await expect(select.locator('option')).toHaveCount(9)
  await select.selectOption('1140')
  await expect(page.getByRole('link',{name:/查看期間影片/})).toHaveAttribute('href',/channelId=1140&from=/)
})
