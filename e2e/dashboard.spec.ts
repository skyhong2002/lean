import { expect, test, type Page } from '@playwright/test'
import { observationPeriod } from '../src/model'
import { ALL_MEDIA } from '../src/catalog'
import AxeBuilder from '@axe-core/playwright'

// The expanded catalog and writes are only exercised against the isolated Playwright app.
async function directory(page:Page) {
  expect(new URL(test.info().project.use.baseURL!).hostname).toBe('127.0.0.1')
  const rows = ALL_MEDIA.map(({id,name},i)=>({id,name,version:null,last24h:id==='musou' ? 100 : i}))
  let missing = ''
  await page.route('**/api/me',route=>route.fulfill({json:{user:null,google:false,media:true}}))
  await page.route('**/api/media',route=>route.fulfill({json:{
    generatedAt:new Date().toISOString(),validFor:240000,last24h:3000,publishingMedia24h:90,
    media:rows.filter(row=>row.id!==missing),
  }}))
  await page.route('**/api/news',route=>route.fulfill({json:{
    generatedAt:new Date().toISOString(),validFor:240000,articlesValidFor:240000,eventsValidFor:0,articlesAvailable:true,events:[],eventHour:null,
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

async function contribute(page:Page) {
  await page.getByRole('button',{name:'貢獻觀察',exact:true}).click()
  await expect(page).toHaveURL(/#\/contribute$/)
}

test('public results stay separate from a draft across routes and reloads',async({page})=>{
  const writes:string[]=[]
  page.on('request',req=>{if(req.method()==='POST') writes.push(req.url())})
  await directory(page)
  const results=page.locator('.home-results')
  await expect(results).toContainText('尚無公開結果')
  await expect(results).not.toContainText('0.0%')
  await expect(page.locator('main input, main select, main textarea, .dash-picks, .dash-mine')).toHaveCount(0)
  await expect(page.getByRole('button',{name:/標註媒體觀點/})).toHaveCount(0)
  await page.getByRole('button',{name:'下一頁結果'}).click()
  await expect(results).toContainText('9–16')
  await page.getByRole('button',{name:'上一頁結果'}).click()
  await contribute(page)
  await page.getByLabel('沃草 偏綠').check()
  await page.goBack()
  await expect(page.locator('.home-result-row').first()).toContainText('沃草')
  await expect(results.locator('.home-result-row [data-choice] .result-track')).toHaveCount(8*4)
  await expect(results.locator('[data-choice] i')).toHaveCount(0)
  await expect(results.locator('.home-result-row').first().locator('td').nth(1)).toContainText('—')
  await expect(page.locator('main input,main select,.dash-mine')).toHaveCount(0)
  await page.goForward()
  await expect(page.getByLabel('沃草 偏綠')).toBeChecked()
  await page.reload()
  await expect(page.locator('h1')).toHaveText('貢獻媒體觀察')
  await expect(page.getByLabel('沃草 偏綠')).not.toBeChecked()
  expect(writes).toEqual([])
})

test('contribution answers span pages, require consent, and stay retractable',async({page})=>{
  const writes:string[]=[]
  page.on('request',req=>{if(req.method()==='POST') writes.push(new URL(req.url()).pathname)})
  await page.setViewportSize({width:390,height:844})
  await directory(page)
  await contribute(page)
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
  await page.getByRole('button',{name:'更多新聞'}).click()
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
  await contribute(page)
  await page.getByLabel('搜尋媒體或簡稱').fill('ftv')
  await expect(page.getByRole('checkbox',{name:'民視新聞網 偏紅'})).toBeChecked()
  for (const width of [320,768,1024,1440]) {
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  }
  const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
  expect(axe.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([])
})

test('browser history restores annotation without putting private state in URLs',async({page})=>{
  await directory(page)
  await page.getByRole('button',{name:'更多新聞'}).click()
  await page.getByRole('button',{name:'標註媒體觀點，民視新聞網'}).click()
  await page.goBack()
  await expect(page).toHaveURL(/#\/topics$/)
  await page.goForward()
  await expect(page.locator('main h1')).toHaveText('民視新聞網')
  await expect(page).toHaveURL('/')
  await page.reload()
  await expect(page.locator('.dash-stats')).toContainText(ALL_MEDIA.length+'家')
  await expect(page.locator('main h1')).toHaveText('媒體即時看板')
})

test('readers can review and remove just the missing response before consent',async({page})=>{
  const update=await directory(page)
  await contribute(page)
  await page.getByLabel('沃草 偏綠').check()
  await page.getByRole('button',{name:'新聞與議題'}).click()
  await page.getByRole('button',{name:'標註媒體觀點，民視新聞網'}).click()
  await page.getByRole('button',{name:/^偏紅/}).click()
  await update('ftv')
  await page.getByRole('button',{name:/^總覽/}).click()
  await expect(page.getByLabel(/我同意將/)).toHaveCount(0)
  await expect(page.getByText('民視新聞網 · 偏紅')).toBeVisible()
  await page.getByRole('button',{name:'移除民視新聞網的暫缺回答'}).click()
  await expect(page.locator('.opt-in')).toContainText('沃草偏綠')
  await expect(page.getByLabel(/我同意將/)).not.toBeChecked()
  await update('')
  await expect(page.locator('.opt-in')).not.toContainText('民視新聞網')
})

test('approved charts survive a missing directory row without allowing new annotations',async({page})=>{
  const period=observationPeriod(new Date(Date.now()-86400000))
  await page.route('**/api/community?*',route=>route.fulfill({json:{
    active:true,paused:false,windows:[{period,version:'media-v1',updatedAt:new Date().toISOString()}],
    reports:[{id:'cna',total:20,sample:null,counts:{blue:10,green:10,red:0,white:0,varies:0,unclear:0,unfamiliar:0,unsure:0,skip:0}}],
  }}))
  const update=await directory(page)
  await update('cna')
  await expect(page.locator('.dash-stats')).toContainText((ALL_MEDIA.length-1)+'家')
  const row=page.locator('.home-result-row').first()
  await expect(row).toContainText('中央社')
  await expect(row).toContainText('20 份')
  await expect(row.locator('[data-choice=blue]')).toContainText('50.0%')
  await expect(row.locator('[data-choice=red]')).toContainText('0.0%')
  await page.getByRole('button',{name:'下一頁結果'}).click()
  await expect(row.locator('[data-choice] .result-track')).toHaveCount(4)
  await expect(row.locator('[data-choice]')).toHaveText([/—/,/—/,/—/,/—/])
  await page.getByRole('button',{name:'上一頁結果'}).click()
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  await page.route('**/api/community?*',async route=>{await gate; await route.fallback()})
  await page.getByRole('button',{name:'查看中央社的分布'}).click()
  const chart=page.getByRole('region',{name:'第一家分布'})
  try {
    await expect(chart).toContainText('中央社')
    await expect(chart.getByRole('button',{name:/標註/})).toHaveCount(0)
  } finally { release() }
  await expect(chart).toContainText('回覆 20 份')
  await expect(chart).toContainText('暫停標註')
  await update('')
  await expect(chart.getByRole('button',{name:'標註 中央社 的觀點'})).toBeEnabled()
})

test('sharing more than eight answers keeps opt-in select all and paginates cards',async({page,context})=>{
  await context.grantPermissions(['clipboard-write','clipboard-read'])
  await directory(page)
  await contribute(page)
  const checks=page.locator('.home-stations').getByRole('checkbox',{name:/偏綠$/})
  await expect(checks).toHaveCount(8)
  for (const check of await checks.all()) await check.check()
  await page.getByRole('button',{name:'下一頁媒體'}).click()
  await checks.first().check()
  await page.getByRole('button',{name:'分享圖卡',exact:true}).click()
  await expect(page.locator('.pick-head')).toContainText('已選 0 / 9 家')
  await page.getByRole('button',{name:'全部選取'}).click()
  await expect(page.locator('.pick-head')).toContainText('已選 9 / 9 家')
  await expect(page.locator('.share-preview')).toContainText('第 1 / 2 張')
  await page.getByRole('button',{name:'下一張'}).click()
  await page.getByRole('button',{name:'複製同題連結'}).click()
  expect(new URL(await page.evaluate(()=>navigator.clipboard.readText())).hash).toBe('#/contribute/'+ALL_MEDIA.at(-1)!.id)
  await page.getByRole('button',{name:'複製活動連結'}).click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(new URL('/',page.url()).href)
  await page.getByRole('button',{name:'全部取消'}).click()
  await page.getByRole('button',{name:'選取本頁'}).click()
  await expect(page.locator('.pick-head')).toContainText('已選 8 / 9 家')
})

test('quick annotations show editorial scope in place',async({page})=>{
  await directory(page)
  await contribute(page)
  await page.getByLabel('搜尋媒體或簡稱').fill('cna')
  const row=page.locator('.home-stations li').first()
  await row.getByText('收錄範圍').click()
  await expect(row.getByText(ALL_MEDIA[0].scope)).toBeVisible()
  await row.getByLabel('中央社 偏綠').check()
})

test('each history entry remembers its own outlet only in the current document',async({page})=>{
  await directory(page)
  await page.getByRole('button',{name:'更多新聞'}).click()
  await page.getByRole('button',{name:'標註媒體觀點，民視新聞網'}).click()
  await expect(page.locator('main h1')).toHaveText('民視新聞網')
  expect(await page.evaluate(()=>JSON.stringify(history.state))).not.toContain('ftv')
  await page.getByRole('navigation',{name:'主選單'}).getByRole('button',{name:'即時看板'}).click()
  await contribute(page)
  await page.getByLabel('搜尋媒體或簡稱').fill('cna')
  await page.locator('.home-stations .dash-name').first().click()
  await expect(page.locator('main h1')).toHaveText('中央社')
  await page.goBack()
  await expect(page.locator('main h1')).toHaveText('貢獻媒體觀察')
  await page.goBack()
  await page.goBack()
  await expect(page.locator('main h1')).toHaveText('民視新聞網')
  await page.goForward()
  await page.goForward()
  await page.goForward()
  await expect(page.locator('main h1')).toHaveText('中央社')
})

test('news arriving after event expiry retains fresh headlines and vice versa',async({page})=>{
  await directory(page)
  const now=new Date().toISOString()
  let articleFirst=false
  await page.route('**/api/news',async route=>{
    await new Promise(resolve=>setTimeout(resolve,60))
    await route.fulfill({json:{
      generatedAt:now,validFor:5,articlesValidFor:articleFirst?5:200000,eventsValidFor:articleFirst?200000:5,
      articlesAvailable:true,articles:[{id:2,media:'ftv',mediaTitle:'民視新聞網',title:'仍然有效的新聞',url:'https://example.org/',publishedAt:now}],
      eventHour:now,events:[{title:'仍然有效的事件',url:'https://example.org/',count:1,hours:[],articles:[]}],
    }})
  })
  const refresh=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await refresh()
  await expect(page.locator('.news-story')).toContainText('仍然有效的新聞')
  await expect(page.locator('.news-strip')).toContainText('暫時無法取得同題報導')
  articleFirst=true
  await refresh()
  await expect(page.locator('.news-strip')).toContainText('仍然有效的事件')
  await expect(page.locator('.news-story')).toHaveCount(0)
})

test('server waiting time is not deducted twice from fresh headlines',async({page})=>{
  await directory(page)
  await page.route('**/api/news',async route=>{
    await new Promise(resolve=>setTimeout(resolve,1300))
    const now=new Date().toISOString()
    await route.fulfill({json:{
      generatedAt:now,waitMs:1300,validFor:950,articlesValidFor:950,eventsValidFor:200000,
      articlesAvailable:true,articles:[{id:3,media:'ftv',mediaTitle:'民視新聞網',title:'剛取得的報導',url:'https://example.org/',publishedAt:now}],
      eventHour:now,events:[{title:'有效的同題報導',url:'https://example.org/',count:1,hours:[],articles:[]}],
    }})
  })
  const response=page.waitForResponse('**/api/news')
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await response
  await expect(page.locator('.news-story')).toContainText('剛取得的報導')
  await expect(page.locator('.news-story')).toHaveCount(0)
  await expect(page.locator('.news-strip')).toContainText('有效的同題報導')
})

test('public history restores the requested outlet and never substitutes another after removal',async({page})=>{
  const update=await directory(page)
  await page.getByRole('button',{name:'查看沃草的分布'}).click()
  const first=page.getByLabel('第一家媒體')
  const id=await first.inputValue()
  await expect(first.locator('option:checked')).toContainText('沃草')
  await page.goBack()
  await page.goForward()
  await expect(page).toHaveURL(/#\/public$/)
  await expect(first).toHaveValue(id)
  await update(id)
  const chart=page.getByRole('region',{name:'第一家分布'})
  await expect(chart).toContainText('沃草目前沒有可顯示的分布')
  await expect(chart.getByRole('button',{name:/標註/})).toHaveCount(0)
  await update('')
  await expect(first).toHaveValue(id)
  await first.selectOption('cna')
  await page.goBack()
  await page.goForward()
  await expect(first).toHaveValue('cna')
  expect(await page.evaluate(()=>JSON.stringify(history.state))).not.toContain('cna')
})

test('a missing historical outlet leaves the other published chart visible',async({page})=>{
  const periods=[1,2].map(n=>observationPeriod(new Date(Date.now()-n*86400000)))
  await page.route('**/api/community?*',route=>{
    const older=new URL(route.request().url()).searchParams.get('view')===periods[1]
    return route.fulfill({json:{
      active:true,paused:false,windows:periods.map(period=>({period,version:'media-v1',updatedAt:new Date().toISOString()})),
      reports:(older?['ftv']:['cna','ftv']).map(id=>({id,total:20,sample:null,counts:{blue:10,green:10,red:0,white:0,varies:0,unclear:0,unfamiliar:0,unsure:0,skip:0}})),
    }})
  })
  const update=await directory(page)
  await update('cna')
  await expect(page.locator('.dash-stats')).toContainText((ALL_MEDIA.length-1)+'家')
  await page.getByRole('button',{name:'查看中央社的分布'}).click()
  await expect(page.getByLabel('第二家媒體')).toHaveValue('ftv')
  await page.getByLabel('切換觀察期').selectOption(periods[1])
  await expect(page.getByRole('region',{name:'第一家分布'})).toContainText('中央社目前沒有可顯示的分布')
  await expect(page.getByRole('region',{name:'第二家分布'})).toContainText('回覆 20 份')
  await expect(page.getByLabel('第二家媒體')).toHaveValue('ftv')

  // Swap sides and check the same missing outlet in the second position.
  await page.getByLabel('切換觀察期').selectOption(periods[0])
  await expect(page.getByLabel('第一家媒體')).toHaveValue('cna')
  await page.getByLabel('第一家媒體').selectOption('ftv')
  const right=page.getByRole('region',{name:'第二家分布'})
  await expect(page.getByLabel('第二家媒體')).toHaveValue('cna')
  await page.getByLabel('切換觀察期').selectOption(periods[1])
  await expect(page.getByRole('region',{name:'第一家分布'})).toContainText('回覆 20 份')
  await expect(right).toContainText('回覆數未公開')
  await expect(page.getByLabel('第二家媒體')).toHaveValue('cna')
  await expect(right.getByRole('button',{name:/標註/})).toHaveCount(0)
  await page.getByLabel('切換觀察期').selectOption(periods[0])
  await expect(right).toContainText('回覆 20 份')
  await expect(page.getByLabel('第二家媒體')).toHaveValue('cna')
})

const signedIn={user:{name:'讀者',id:'test',provider:'google',theme:'system',username:null},google:true,media:true}

test('closing the guide after cross-tab sign-in returns to the homepage URL',async({page})=>{
  await directory(page)
  await contribute(page)
  await page.getByRole('link',{name:'隱私與資料刪除'}).click()
  await expect(page).toHaveURL(/method\/#privacy$/)
  await page.route('**/api/me',route=>route.fulfill({json:signedIn}))
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.getByRole('button',{name:'回首頁',exact:true}).click()
  await expect(page.locator('main:visible h1')).toHaveText('媒體即時看板')
  await expect(page).toHaveURL('/')
})

test('cross-tab sign-in resets the contribution route while preserving the draft',async({page})=>{
  await directory(page)
  await contribute(page)
  await page.getByLabel('沃草 偏綠').check()
  await page.route('**/api/me',route=>route.fulfill({json:signedIn}))
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.local-notice')).toContainText('已在另一頁登入')
  await expect(page).toHaveURL('/')
  await contribute(page)
  await expect(page.getByLabel('沃草 偏綠')).toBeChecked()
})

test('old saved drafts clearly show their submission period closed on the contribution page',async({page})=>{
  const period=observationPeriod(new Date(Date.now()-86400000))
  await page.route('**/api/me',route=>route.fulfill({json:{...signedIn,media:false}}))
  await page.route('**/api/history',route=>route.fulfill({json:{
    rows:[{id:'previous',createdAt:new Date().toISOString(),period,answers:{cna:['blue'],musou:['green']}}],
  }}))
  await page.goto('/')
  await page.getByRole('button',{name:'帳號，讀者'}).click()
  await page.getByRole('button',{name:'作答紀錄'}).click()
  await page.locator('.account-records summary').click()
  await expect(page.locator('.account-records')).toContainText('沃草（本期名單外）')
  await page.getByRole('button',{name:'載入作答'}).click()
  await expect(page.locator('.opt-in')).toContainText('本期未開放')
  await page.getByRole('button',{name:'貢獻',exact:true}).click()
  await expect(page.locator('.contribute-note')).toContainText('這份草稿已過收件期')
  await expect(page.getByLabel('中央社 偏藍')).toBeChecked()
})

test('friends can answer the same outlets without receiving the sender’s answers',async({page,context})=>{
  await context.grantPermissions(['clipboard-write','clipboard-read'])
  await directory(page)
  await contribute(page)
  await page.getByLabel('沃草 偏綠').check()
  await page.getByLabel('沃草 偏白').check()
  await page.getByLabel('搜尋媒體或簡稱').fill('中央社')
  await page.getByLabel('中央社 其他情況').selectOption('varies')
  await expect(page.locator('.dash-mine')).toContainText('沃草')
  await page.getByRole('button',{name:'分享圖卡',exact:true}).click()
  const copy=page.getByRole('button',{name:'複製同題連結'})
  await expect(copy).toBeDisabled()
  await page.locator('.pick-list').getByRole('checkbox',{name:/沃草/}).check()
  await copy.click()
  const link=await page.evaluate(()=>navigator.clipboard.readText())
  expect(new URL(link).hash).toBe('#/contribute/musou')
  const recipient=await context.newPage()
  await directory(recipient)
  await recipient.goto(link)
  await expect(recipient.locator('.home-stations li')).toHaveCount(1)
  await expect(recipient.getByLabel('沃草 偏綠')).not.toBeChecked()
  await recipient.getByLabel('沃草 偏紅').check()
  await recipient.locator('.home-stations .dash-name').click()
  await expect(recipient.locator('.ballot-list li')).toHaveCount(1)
  await expect(recipient.getByRole('button',{name:'完成，看總覽'})).toBeVisible()
  await recipient.goBack()
  await recipient.goForward()
  await expect(recipient.locator('.ballot-list li')).toHaveCount(1)
  await recipient.goBack()
  await recipient.getByRole('button',{name:'看全部媒體'}).click()
  await expect(recipient.locator('.home-stations li')).toHaveCount(8)
  await expect(recipient.getByLabel('沃草 偏紅')).toBeChecked()
  await recipient.goBack()
  await expect(recipient.locator('.home-stations li')).toHaveCount(1)
  await expect(recipient.getByLabel('沃草 偏紅')).toBeChecked()
})

test('the dashboard opens its current set separately and never fills missing outlets',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  const remove=await directory(page)
  await page.getByRole('button',{name:'下一頁結果'}).click()
  const ids=ALL_MEDIA.slice(-16,-8).map(m=>m.id)
  await page.getByRole('button',{name:'說說你對這 8 家的看法'}).click()
  expect(new URL(page.url()).hash).toBe('#/contribute/'+ids.join(','))
  await expect(page.locator('.home-stations li')).toHaveCount(8)
  await remove(ids[0])
  await expect(page.locator('.home-stations li')).toHaveCount(7)
  await expect(page.getByText(/1 家暫時無法標註/)).toBeVisible()
  await expect(page.locator('main input:checked')).toHaveCount(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})

test('resume after overview or sharing stays on the invitation while totals cover the directory',async({page})=>{
  await directory(page)
  await page.goto('/#/contribute/cna,musou')
  await page.getByLabel('中央社 其他情況').selectOption('varies')
  await page.getByRole('button',{name:'查看總覽'}).click()
  await expect(page.locator('.result-counts')).toContainText('已答 1 / '+ALL_MEDIA.length)
  await page.getByRole('button',{name:'製作分享圖卡'}).click()
  await page.goBack()
  await page.getByRole('button',{name:'繼續標註'}).click()
  await expect(page.locator('#ballot-media')).toContainText('沃草')
  await page.getByRole('button',{name:'略過這家'}).click()
  await page.getByRole('button',{name:'完成，看總覽'}).click()
  await expect(page.getByRole('button',{name:'繼續標註'})).toHaveCount(0)
})

test('a disappearing ballot returns to the remaining invited outlets',async({page})=>{
  const remove=await directory(page)
  await page.goto('/#/contribute/cna,musou')
  await page.locator('.home-stations .dash-name').first().click()
  await remove('cna')
  await page.getByRole('button',{name:'選擇其他媒體'}).click()
  await expect(page.locator('.home-stations li')).toHaveCount(1)
  await expect(page.locator('.home-stations li')).toContainText('沃草')
})
