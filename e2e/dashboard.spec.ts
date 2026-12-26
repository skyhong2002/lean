import { expect, test, type Page } from '@playwright/test'
import { ALL_MEDIA } from '../src/catalog'
import AxeBuilder from '@axe-core/playwright'

// The expanded catalog and writes are only exercised against the isolated Playwright app.
async function directory(page:Page) {
  expect(new URL(test.info().project.use.baseURL!).hostname).toBe('127.0.0.1')
  const rows = ALL_MEDIA.map(({id,name},i)=>({id,name,version:null,last24h:i}))
  let missing = ''
  await page.route('**/api/me',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,json:{...await response.json(),media:true}})
  })
  await page.route('**/api/media',route=>route.fulfill({json:{
    generatedAt:new Date().toISOString(),validFor:240000,last24h:3000,publishingMedia24h:90,
    media:rows.filter(row=>row.id!==missing),
  }}))
  await page.route('**/api/news',route=>route.fulfill({json:{
    generatedAt:new Date().toISOString(),validFor:240000,articlesAvailable:true,events:[],eventHour:null,
    articles:[{id:1,media:'ftv',mediaTitle:'民視新聞網',title:'測試環境的來源標題',url:'https://example.org/',publishedAt:new Date().toISOString()}],
  }}))
  await page.goto('/')
  await expect(page.locator('.dash-stats')).toContainText(ALL_MEDIA.length+'家')
  await expect(page.locator('.news-story')).toHaveCount(1)
  return async (id:string)=>{
    missing=id
    const update=page.waitForResponse('**/api/media')
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
    await update
  }
}

test('dashboard answers span pages, require consent, and stay retractable',async({page})=>{
  const writes:string[]=[]
  page.on('request',req=>{if(req.method()==='POST') writes.push(new URL(req.url()).pathname)})
  await page.setViewportSize({width:390,height:844})
  await directory(page)
  const first=page.getByRole('checkbox',{name:'沃草 偏綠'})
  await first.check()
  await page.getByRole('checkbox',{name:'沃草 偏藍'}).check()
  await expect(first).toBeChecked()
  await page.getByRole('button',{name:'下一頁媒體'}).click()
  await page.getByLabel('搜尋媒體或簡稱').fill('梅花')
  await page.getByLabel('梅花新聞網 其他情況').selectOption('varies')
  await page.getByRole('button',{name:'檢查與提交'}).click()
  const consent=page.locator('.opt-in')
  await expect(consent).toContainText('梅花新聞網依議題而異')
  await expect(consent).toContainText('沃草偏藍、偏綠')
  const submit=page.getByRole('button',{name:'提交回答'})
  await expect(submit).toBeDisabled()
  expect(writes).toEqual([])
  await page.getByLabel(/我同意將/).check()
  await submit.click()
  await expect(page.getByText('已提交本期回答。')).toBeVisible()
  await page.reload()
  await page.getByRole('button',{name:/^總覽/}).click()
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:/撤回回答/}).click()
  await expect(page.getByText(/已撤回 .* 的回答/)).toBeVisible()
  expect(writes).toEqual(['/api/community','/api/community'])
})

test('header destinations, media selection and draft survive navigation and feed changes',async({page})=>{
  const update=await directory(page)
  await page.getByRole('button',{name:'標註媒體觀點，民視新聞網'}).click()
  await page.getByRole('button',{name:/^偏紅/}).click()
  await update('cna')
  await expect(page.locator('h1')).toHaveText('民視新聞網')
  await update('ftv')
  await expect(page.locator('h1')).toContainText('暫時無法載入')
  await page.getByRole('button',{name:/^總覽/}).click()
  await expect(page.locator('main')).toContainText('仍可撤回')
  await expect(page.getByLabel(/我同意將/)).toHaveCount(0)
  await update('')
  await expect(page.locator('.opt-in')).toContainText('民視新聞網偏紅')
  const nav=page.getByRole('navigation',{name:'主選單'})
  for (const [name,path] of [['群體分布','public'],['偏好清單','studio'],['媒體規模','insights'],['新聞與議題','topics']]) {
    await nav.getByRole('button',{name}).click()
    expect(new URL(page.url()).hash).toBe('#/'+path)
    await expect(page.locator('main:visible h1')).toBeVisible()
  }
  await page.goBack()
  await expect(page.locator('main:visible h1')).toHaveText('媒體規模與認知')
  await nav.getByRole('button',{name:'即時看板'}).click()
  await page.getByLabel('搜尋媒體或簡稱').fill('ftv')
  await expect(page.getByRole('checkbox',{name:'民視新聞網 偏紅'})).toBeChecked()
  for (const width of [320,768,1024,1440]) {
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  }
  const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
  expect(axe.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([])
})
